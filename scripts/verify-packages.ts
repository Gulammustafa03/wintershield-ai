import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { env } from 'node:process'
import { unzipSync } from 'fflate'
import { chromium } from 'playwright-core'
import axe from 'axe-core'
import { digest } from './artifacts.ts'

const root = 'release/local/'
const sums = (await readFile(root + 'SHA256SUMS', 'utf8')).trim().split('\n')
assert.equal(sums.length, 3)
async function open(kind: string) {
  const name = 'wintershield-' + kind + '.zip'
  const bytes = await readFile(root + name)
  assert.ok(sums.includes(digest(bytes) + '  ' + name), 'Missing or mismatched archive checksum')
  return unzipSync(bytes)
}
const sam = await open('sam')
assert.deepEqual(Object.keys(sam).sort(), ['ApiFunction/handler.mjs', 'template.yaml'])
for (const file of Object.keys(sam))
  assert.equal(digest(sam[file]!), digest(await readFile('.aws-sam/build/' + file)))
const browser = await chromium.launch({ channel: env.CHROME_CHANNEL || 'chrome' })
const origin = 'https://offline.example.test'
await mkdir('test-results/packages', { recursive: true })
try {
  for (const kind of ['setup', 'demo']) {
    const files = await open(kind)
    const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' })
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.type())
    })
    page.on('pageerror', (err) => errors.push(err.name))
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      const path = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
      if (
        url.origin !== origin ||
        route.request().method() !== 'GET' ||
        !Object.hasOwn(files, path)
      ) {
        errors.push('Unexpected request')
        return route.abort()
      }
      const mime: Record<string, string> = {
        html: 'text/html',
        js: 'text/javascript',
        css: 'text/css',
        json: 'application/json',
        svg: 'image/svg+xml',
      }
      const type = mime[path.split('.').pop()!]
      assert.ok(type)
      await route.fulfill({ body: Buffer.from(files[path]!), contentType: type })
    })
    page.setDefaultTimeout(12000)
    await page.goto(origin)
    const heading = (name: string) => page.getByRole('heading', { name, exact: true }).waitFor()
    await heading(kind === 'demo' ? 'Tonight’s relief queue' : 'Workspace unavailable')
    await page.addScriptTag({ content: axe.source })
    if (kind === 'demo') {
      await page.getByRole('button', { name: 'Review allocation', exact: true }).click()
      assert.ok(await page.getByRole('button', { name: 'Confirm reservation' }).isDisabled())
      await page.keyboard.press('Escape')
    } else {
      assert.equal(await page.locator('.metrics').count(), 0)
    }
    await page.getByRole('link', { name: 'System status', exact: true }).click()
    await heading('API not connected')
    for (const width of [320, 360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      )
      assert.deepEqual(await page.evaluate('axe.run().then(r=>r.violations.map(v=>v.id))'), [])
      if (width === 360)
        await page.screenshot({ path: 'test-results/packages/' + kind + '-360.png' })
    }
    await page.getByRole('link', { name: 'Back to overview' }).click()
    await heading(kind === 'demo' ? 'Tonight’s relief queue' : 'Workspace unavailable')
    assert.deepEqual(errors, [])
    await page.close()
    console.log(
      kind +
        ' ZIP passed root loading, isolated status, five width/axe checks and return navigation',
    )
  }
} finally {
  await browser.close()
}
console.log('All three checksums verified. SAM archive matches the built template and handler.')
