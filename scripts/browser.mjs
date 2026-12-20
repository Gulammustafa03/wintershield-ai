// Run after npm run build and npm run build:demo. Uses the local Chrome installation.
import assert from 'node:assert/strict'
import console from 'node:console'
import { resolve } from 'node:path'
import { mkdir, readdir } from 'node:fs/promises'
import process from 'node:process'
import { createServer, preview } from 'vite'
import { chromium } from 'playwright-core'
import axe from 'axe-core'

const output = resolve('test-results/dispatch-room')
await mkdir(output, { recursive: true })
process.chdir('apps/web')
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
const page = await browser.newPage({ reducedMotion: 'reduce' })
page.setDefaultTimeout(6000)
const problems = []
const writes = []
page.on('console', (message) => {
  if (message.type() === 'error') problems.push(message.text())
})
page.on('pageerror', (error) => problems.push(error.message))
page.on('request', (request) => {
  if (!['GET', 'HEAD'].includes(request.method())) writes.push(request.url())
})

const button = (name) => page.getByRole('button', { name, exact: true })
const heading = (name) => page.getByRole('heading', { name, exact: true }).waitFor()
const link = (name) => page.getByRole('link', { name, exact: true })
const screenshot = (name) =>
  page.screenshot({ path: resolve(output, name + '.png'), fullPage: !name.startsWith('review') })
const checkFocus = async (locator) =>
  assert.ok(await locator.evaluate((e) => e === e.ownerDocument.activeElement), 'Focus lost')
const launch = { host: '127.0.0.1', port: 0, strictPort: true }
let scans = 0

async function inspect(label) {
  const excess = await page.locator('html').evaluate((html) => html.scrollWidth - html.clientWidth)
  assert.ok(excess <= 0, label + ' overflow ' + excess)
  const clipped = await page
    .locator('main, dialog[open], summary, .bar, .sheet, .metrics > div')
    .evaluateAll((nodes) =>
      nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className || n.tagName),
    )
  assert.deepEqual(clipped, [], label + ' clipped content')
  const violations = await page.evaluate(
    'axe.run().then(r=>r.violations.map(v=>[v.id,v.nodes.map(n=>n.target)]))',
  )
  scans++
  if (violations.length) problems.push([label, violations])
}
async function navigate(name, narrow) {
  if (narrow) await button('Open navigation').click()
  await link(name).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
}

async function checkSize(width, height) {
  const narrow = width <= 1000
  await page.setViewportSize({ width, height })
  await page.goto(dev.resolvedUrls.local[0])
  await heading('Tonight’s relief queue')
  await page.addScriptTag({ content: axe.source })
  assert.equal(await page.locator('.queue summary').count(), 3)
  assert.deepEqual(await page.locator('.metrics b').allTextContents(), [
    '150',
    '100',
    '0',
    '0',
    '50',
  ])
  assert.equal(await page.locator('.ring strong').textContent(), '66.7%')
  assert.ok(await page.locator('.scenario-tag').isVisible())
  await inspect(width + ' overview')
  await screenshot('overview-' + width)

  if (narrow) {
    const menu = button('Open navigation')
    await menu.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('dialog').waitFor()
    await inspect(width + ' navigation')
    await page.keyboard.press('Escape')
    await checkFocus(menu)
  } else {
    await button('Collapse sidebar').click()
    await button('Expand sidebar').click()
  }

  const first = page.locator('.queue summary').first()
  await first.focus()
  await page.keyboard.press('Enter')
  await heading('Why this priority?')
  assert.deepEqual(await page.locator('details[open] dd').allTextContents(), ['60', '0', '0', '60'])
  await inspect(width + ' expanded')
  if (width === 1440) await screenshot('priority')
  await page.keyboard.press('Space')

  await button('Weather source').click()
  await heading('Weather evidence')
  assert.deepEqual(await page.locator('.weather-list b').allTextContents(), ['4°C', '7°C', '9°C'])
  await inspect(width + ' weather')
  await button('Close').click()

  const review = button('Review allocation')
  const briefing = button('View allocation briefing')
  await briefing.click()
  await page.getByText('Rule-based explanation', { exact: true }).waitFor()
  assert.deepEqual(await page.locator('.briefing-numbers dd').allTextContents(), [
    '150',
    '100',
    '50',
  ])
  await inspect(width + ' rules briefing')
  await page.keyboard.press('Escape')
  await checkFocus(briefing)
  await link('View relief queue').focus()
  await page.keyboard.press('Tab')
  await checkFocus(review)
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').waitFor()
  assert.ok(await button('Confirm reservation').isDisabled())
  const choices = page.getByRole('radio')
  assert.equal(await choices.count(), 2)
  await choices.first().focus()
  await page.keyboard.press('ArrowDown')
  assert.ok(await choices.last().isChecked())
  assert.deepEqual(await page.locator('dialog dd').allTextContents(), [
    '100 blankets',
    '40 blankets',
    '60 blankets',
    '10 blankets',
  ])
  await inspect(width + ' review')
  if (width === 1440 || width === 360) await screenshot('review-' + width)
  await page.keyboard.press('Escape')
  await checkFocus(review)
  assert.equal(await page.locator('.available b').textContent(), '100')

  await navigate('Relief Queue 3 shelters', narrow)
  await heading('Relief queue')
  await page.getByLabel('Sort shelters').selectOption({ label: 'Shelter name' })
  assert.equal(await page.locator('.site strong').first().textContent(), 'North Relief Point')
  const search = page.getByRole('searchbox')
  await search.fill('west delhi')
  assert.equal(await page.locator('.queue summary').count(), 1)
  await search.fill('absent')
  await heading('No matching shelters')
  await button('Clear search').click()
  await inspect(width + ' relief queue')
  await navigate('Dispatches', narrow)
  await heading('No dispatches yet')
  await inspect(width + ' dispatches')
  await navigate('Activity', narrow)
  await heading('Scenario timeline')
  await inspect(width + ' activity')
  await navigate('System status', narrow)
  await heading('API online')
  await inspect(width + ' health')
  const id = await page.locator('.health dd').last().innerText()
  await page.route('**/health', (route) => route.fulfill({ status: 200, json: { data: {} } }), {
    times: 1,
  })
  await button('Check again').click()
  await heading('Check failed')
  await page.keyboard.press('Enter')
  await heading('API online')
  assert.notEqual(await page.locator('.health dd').last().innerText(), id)
  await page.goBack()
  await heading('Scenario timeline')
  await navigate('Overview', narrow)
  await heading('Tonight’s relief queue')
  console.log(width + 'px navigation, keyboard, evidence, dialog, search, health and layout passed')
}

async function checkRecovery() {
  let resume
  const paused = new Promise((resolve) => {
    resume = resolve
  })
  await page.route('**/*demo-v1.json*', async (route) => {
    if (route.request().resourceType() !== 'fetch') return route.continue()
    await paused
    await route.fulfill({ status: 200, json: { mode: 'LIVE' } })
  })
  await page.goto(dev.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' })
  await heading('Loading scenario…')
  resume()
  await heading('Scenario unavailable')
  await page.unroute('**/*demo-v1.json*')
  await button('Try again').click()
  await heading('Tonight’s relief queue')
  console.log('Loading, invalid fixture and successful retry passed')
}

async function checkBuild(outDir, title) {
  const server = await preview({ preview: launch, build: { outDir }, logLevel: 'error' })
  try {
    await page.goto(server.resolvedUrls.local[0])
    await heading(title)
    if (outDir === 'dist')
      assert.ok(!(await readdir('dist/assets')).some((name) => name.includes('demo-v1')))
    else assert.equal(await page.locator('.ring strong').textContent(), '66.7%')
    await page.goto(server.resolvedUrls.local[0] + '#/system-status')
    await heading('API online')
    console.log(outDir + ' verified')
  } finally {
    await server.close()
  }
}

const dev = await createServer({ server: launch, logLevel: 'error' })
try {
  await dev.listen()
  const response = await page.request.get(dev.resolvedUrls.local[0] + 'health')
  assert.equal(response.status(), 200)
  assert.deepEqual((await response.json()).data, { status: 'ok', service: 'wintershield' })
  assert.equal((await page.request.get(dev.resolvedUrls.local[0] + 'v1/dashboard')).status(), 404)
  for (const [width, height] of [
    [1440, 960],
    [1024, 850],
    [768, 1024],
    [360, 800],
    [320, 720],
  ]) {
    await checkSize(width, height)
  }
  await checkRecovery()
  await checkBuild('dist', 'Workspace unavailable')
  await checkBuild('dist-demo', 'Tonight’s relief queue')
  assert.deepEqual(writes, [])
  assert.deepEqual(problems, [])
  console.log(scans + ' layout and axe checks passed. Zero console errors, page errors or writes.')
} catch (error) {
  console.error(JSON.stringify(problems))
  await screenshot('unexpected')
  throw error
} finally {
  await browser.close()
  await dev.close()
}
