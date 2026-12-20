// All HTTP traffic is intercepted inside this test. No login or test-claims path ships in the app.
import assert from 'node:assert/strict'
import { randomUUID, createHash } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { unzipSync } from 'fflate'
import { buildWebArchive } from '../../../scripts/artifacts.ts'
import axe from 'axe-core'
import { routes } from '@wintershield/contracts/routes'
import { chromium } from 'playwright-core'
import seed from '../../../fixtures/demo-v1.json' with { type: 'json' }
import { localDatabase } from './localDatabase.ts'
import { seedScenario } from '../src/db/seed.ts'
import { dynamoRepository } from '../src/db/dynamo.ts'
import { createHandler } from '../src/handler.ts'

const origin = 'https://console.example.test'
const api = 'https://api.example.test'
const issuer = 'https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_example'
const domain = 'https://wintershield-example.auth.ap-south-1.amazoncognito.com'
const clientId = 'testclient'
const scope = 'wintershield/dispatch'
const output = resolve('test-results/workflow')
const encoded = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url')

async function browserFiles() {
  // Exercise the actual connected ZIP pipeline without publishing a test configuration.
  const zip = await buildWebArchive({
    client: clientId,
    issuer,
    domain,
    api,
    redirect: origin + '/',
    logout: origin + '/',
  })
  return new Map(
    Object.entries(unzipSync(zip)).map(([name, bytes]) => ['/' + name, Buffer.from(bytes)]),
  )
}

test(
  'coordinator browser · PKCE and real handler writes against DynamoDB Local',
  { timeout: 180000 },
  async (t) => {
    const { client, table } = await localDatabase(t)
    await seedScenario(client, table, seed)
    const repo = dynamoRepository(client, table)
    const handle = createHandler(() => repo)
    const files = await browserFiles()
    const logs = t.mock.method(console, 'info', () => {})
    await mkdir(output, { recursive: true })
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
    t.after(() => browser.close())
    const page = await browser.newPage({
      viewport: { width: 1440, height: 950 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(7000)
    const issues: string[] = []
    page.on('pageerror', (err) => issues.push(err.name))
    page.on('console', (msg) => {
      // Chrome reports deliberately exercised HTTP rejection statuses.
      if (
        msg.type() === 'error' &&
        !/^Failed to load resource: the server responded with a status of (401|403|409)/.test(
          msg.text(),
        )
      )
        issues.push(msg.text().slice(0, 100))
    })
    const subject = 'local-test-coordinator'
    const access = randomUUID()
    const refresh = randomUUID()
    const code = randomUUID()
    let challenge = '',
      nonce = '',
      revoked = false,
      loseResponse = true,
      expired = false,
      forbidden = false
    const writes: string[] = []
    let briefings = 0
    let malformed = false
    const headers = { 'access-control-allow-origin': origin }
    const gateway = async (
      path: string,
      method: string,
      body: string | undefined,
      key: string,
      actor = subject,
      revision?: string,
    ) =>
      handle(
        {
          rawPath: path,
          requestContext: {
            http: { method },
            ...(!expired && {
              authorizer: {
                jwt: {
                  claims: {
                    sub: actor,
                    token_use: 'access',
                    'cognito:groups': forbidden ? [] : ['coordinator'],
                  },
                  scopes: [scope],
                },
              },
            }),
          },
          headers: {
            'content-type': 'application/json',
            'idempotency-key': key,
            'x-plan-revision': revision,
          },
          ...(body ? { body } : {}),
        },
        { awsRequestId: randomUUID() },
      )
    await page.route('**/*', async (route) => {
      const req = route.request()
      const url = new URL(req.url())
      const params = url.searchParams
      if (url.origin === origin) {
        const path = url.pathname === '/' ? '/index.html' : url.pathname
        const body = files.get(path)
        assert.ok(body, 'Unrecognized local asset')
        const contentType = path.endsWith('js')
          ? 'text/javascript'
          : path.endsWith('.css')
            ? 'text/css'
            : path.endsWith('.svg')
              ? 'image/svg+xml'
              : 'text/html'
        return route.fulfill({ body, contentType })
      }
      if (req.method() === 'OPTIONS')
        return route.fulfill({
          status: 204,
          headers: {
            ...headers,
            'access-control-allow-methods': 'POST, GET',
            'access-control-allow-headers':
              'Authorization, Content-Type, Idempotency-Key, X-Plan-Revision',
          },
        })
      if (url.origin === domain) {
        if (url.pathname === '/oauth2/authorize') {
          assert.equal(params.get('response_type'), 'code')
          assert.equal(params.get('client_id'), clientId)
          assert.equal(params.get('redirect_uri'), origin + '/')
          assert.equal(params.get('code_challenge_method'), 'S256')
          assert.equal(params.get('scope'), 'openid ' + scope)
          challenge = params.get('code_challenge')!
          nonce = params.get('nonce')!
          assert.ok(nonce && challenge && params.get('state'))
          // Use a real second navigation, never follow a redirect outside Playwright routing.
          const callback =
            origin + '/?' + new URLSearchParams({ code, state: params.get('state')! })
          return route.fulfill({
            contentType: 'text/html',
            body: '<a href="' + callback + '">Complete test sign-in</a>',
          })
        }
        if (url.pathname === '/logout') {
          assert.equal(params.get('logout_uri'), origin + '/')
          assert.equal(params.get('client_id'), clientId)
          return route.fulfill({ body: 'Test logout complete', contentType: 'text/plain' })
        }
        const form = new URLSearchParams(req.postData() ?? '')
        if (url.pathname === '/oauth2/revoke') {
          revoked = form.get('token') === refresh
          return route.fulfill({ headers, json: {} })
        }
        assert.equal(url.pathname, '/oauth2/token')
        assert.equal(form.has('client_secret'), false)
        assert.equal(form.get('code'), code)
        assert.equal(
          createHash('sha256').update(form.get('code_verifier')!).digest('base64url'),
          challenge,
        )
        const now = Math.floor(Date.now() / 1000)
        const payload = {
          iss: issuer,
          aud: clientId,
          sub: subject,
          iat: now,
          exp: now + 900,
          nonce,
        }
        const id = [encoded({ typ: 'JWT', alg: 'RS256' }), encoded(payload), 'test'].join('.')
        return route.fulfill({
          headers,
          json: {
            token_type: 'Bearer',
            id_token: id,
            access_token: access,
            refresh_token: refresh,
            expires_in: 900,
            scope: 'openid ' + scope,
          },
        })
      }
      assert.equal(url.origin, api)
      assert.ok(req.headers().authorization === 'Bearer ' + access)
      const key = req.headers()['idempotency-key'] ?? ''
      const revision = req.headers()['x-plan-revision']
      if (url.pathname === '/v1/briefings') {
        briefings++
        assert.equal(req.method(), 'POST')
        assert.ok(revision)
        assert.deepEqual(req.postDataJSON(), { scenarioId: 'demo-v1' })
        if (malformed) return route.fulfill({ headers, json: { data: { mode: 'bedrock' } } })
      }
      const result = await gateway(
        url.pathname,
        req.method(),
        req.postData() ?? undefined,
        key,
        subject,
        revision,
      )
      if (req.method() === 'POST' && url.pathname.startsWith('/v1/dispatches')) {
        assert.ok(key)
        writes.push(key)
        if (loseResponse) {
          assert.equal(result.statusCode, 201)
          loseResponse = false
          // The first reservation commits but its response is unreadable.
          return route.fulfill({ headers, json: {}, status: 201 })
        }
      }
      return route.fulfill({
        status: result.statusCode,
        body: result.body,
        headers: { ...result.headers, ...headers },
      })
    })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const heading = (name: string) => page.getByRole('heading', { name, exact: true }).waitFor()
    const capture = async (name: string) =>
      page.screenshot({
        path: resolve(output, name + '.png'),
        fullPage: !name.startsWith('briefing'),
      })
    const click = (name: string) => button(name).click()
    const nav = async (name: string) => {
      if (page.viewportSize()!.width <= 1000) await click('Open navigation')
      await page.getByRole('link', { name, exact: true }).click()
    }
    const login = async () => {
      await click('Sign in with Amazon Cognito')
      await page.getByRole('link', { name: 'Complete test sign-in' }).click()
    }
    let scans = 0
    async function inspect(label: string, widths = [320, 360, 768, 1024, 1440]) {
      await page.addScriptTag({ content: axe.source })
      for (const width of widths) {
        await page.setViewportSize({ width, height: 950 })
        const excess = await page
          .locator('html,main,.sheet,dialog[open],.bar,summary')
          .evaluateAll((nodes) =>
            nodes
              .filter((n) => n.scrollWidth > n.clientWidth + 1)
              .map((n) => n.className || n.nodeName),
          )
        assert.deepEqual(excess, [], label + ' clipping at ' + width)
        const violations = await page.evaluate(
          'axe.run().then(r=>r.violations.map(v=>[v.id,v.nodes.map(n=>n.target)]))',
        )
        assert.deepEqual(violations, [], label + ' accessibility at ' + width)
        if (width === 360 || width === 1440) await capture(label + '-' + width)
        scans++
      }
    }
    const count = async (selector: string, value: string) =>
      page
        .locator(selector + ' b')
        .filter({ hasText: new RegExp('^' + value + '$') })
        .waitFor()
    try {
      await page.goto(origin + '/?code=invalid&state=unrecognized')
      await page.getByRole('alert').waitFor()
      assert.equal(page.url(), origin + '/')
      assert.equal(writes.length, 0)
      await page.goto(origin)
      await heading('Coordinator sign-in')
      await inspect('login')
      await login()
      await heading('Tonight’s relief queue')
      assert.equal(page.url(), origin + '/')
      const stored = await page.evaluate(() =>
        JSON.stringify([window.localStorage, window.sessionStorage]),
      )
      assert.ok(!stored.includes(refresh) && !stored.includes(access))
      await inspect('overview')
      const briefingButton = button('View allocation briefing')
      assert.equal(briefings, 0)
      await briefingButton.focus()
      await page.keyboard.press('Enter')
      await page.getByText('Rule-based explanation', { exact: true }).waitFor()
      assert.equal(briefings, 1)
      assert.deepEqual(await page.locator('.briefing-numbers dd').allTextContents(), [
        '150',
        '100',
        '50',
      ])
      await inspect('briefing')
      await page.locator('.briefing-evidence summary').click()
      await page
        .locator('.briefing-evidence')
        .getByText(/Observed /)
        .first()
        .waitFor()
      await inspect('briefing-sources', [320, 1440])
      await page.keyboard.press('Escape')
      assert.ok(await briefingButton.evaluate((el) => el.ownerDocument.activeElement === el))
      malformed = true
      await briefingButton.click()
      await page.getByText(/The briefing is unavailable/).waitFor()
      malformed = false
      await click('Retry briefing')
      await page.getByText('Rule-based explanation', { exact: true }).waitFor()
      await click('Back to allocation')
      assert.equal(briefings, 3)
      assert.equal((await repo.dispatches!.activity({})).items.length, 0)
      await nav('Relief Queue 3 shelters')
      await page.locator('.simulation summary').click()
      await page.getByLabel('Available blankets').fill('20')
      await click('Preview only')
      await page.getByText('What-if preview · Reservations disabled', { exact: true }).waitFor()
      assert.equal(await button('Review allocation').count(), 0)
      assert.equal(await briefingButton.count(), 0)
      assert.equal(writes.length, 0)
      await inspect('preview', [320, 1440])
      await nav('Dispatches')
      await heading('What-if preview active')
      assert.equal(await page.locator('.board').count(), 0)
      await nav('Relief Queue 3 shelters')
      await click('Reset preview')
      await click('Review allocation')
      await click('Confirm reservation')
      await heading('Dispatch result unconfirmed')
      await page.reload()
      await login()
      await heading('Dispatch result unconfirmed')
      await click('Retry same request')
      await heading('Tonight’s relief queue')
      assert.equal(writes.length, 2)
      assert.equal(writes[0], writes[1])
      assert.equal((await repo.dispatches!.list({})).items.length, 1)
      await nav('Dispatches')
      await button('Start transit').waitFor()
      await inspect('reserved')
      await click('Start transit')
      await page.getByRole('dialog').getByRole('button', { name: 'Start transit' }).click()
      await button('Confirm delivery').waitFor()
      await click('Confirm delivery')
      await page.getByRole('dialog').getByRole('button', { name: 'Confirm delivery' }).click()
      await page.locator('.stage.DELIVERED').waitFor()
      await nav('Activity')
      await page.locator('.audit li').nth(2).waitFor()
      await inspect('audit')
      await nav('Overview')
      await count('.delivered', '60')
      await count('.available', '40')
      await briefingButton.click()
      await page.getByText(/40 of 90 blankets still needed/).waitFor()
      await click('Back to allocation')
      await click('Review allocation')
      const stale = await gateway(
        '/v1/dispatches',
        'POST',
        JSON.stringify({
          scenarioId: 'demo-v1',
          shelterId: 'C',
          qty: 1,
          expected: { stockVersion: 2, scenarioVersion: 1, shelterVersion: 1, weatherVersion: 1 },
        }),
        randomUUID(),
        'second-coordinator',
      )
      assert.equal(stale.statusCode, 201)
      await click('Back')
      await briefingButton.click()
      await page.getByText(/The plan has changed/).waitFor()
      await click('Back to allocation')
      await click('Review allocation')
      await click('Confirm reservation')
      await heading('Dispatch conflict')
      await inspect('conflict', [320, 1440])
      await click('Refresh workspace')
      await count('.available', '39')
      await click('Review allocation')
      await click('Confirm reservation')
      await count('.available', '0')
      await nav('Dispatches')
      await page
        .locator('.board li')
        .filter({ hasText: '39 blankets' })
        .getByRole('button', { name: 'Cancel reservation' })
        .click()
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel reservation' }).click()
      await page.locator('.stage.CANCELLED').waitFor()
      const state = await repo.read()
      assert.equal(state?.stock.available, 39)
      assert.equal((await repo.dispatches!.activity({})).items.length, 6)
      await page.clock.install()
      await page.clock.fastForward(16 * 60 * 1000)
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await heading('Session expired')
      await login()
      await heading('Tonight’s relief queue')
      expired = true
      await click('Refresh workspace')
      await heading('Session expired')
      assert.equal(await page.locator('.board').count(), 0)
      expired = false
      forbidden = true
      await login()
      await heading('Access restricted')
      await click('Sign out')
      await page.getByText('Test logout complete').waitFor()
      assert.ok(revoked)
      assert.deepEqual(issues, [])
      const statuses = new Set<number>()
      for (const entry of logs.mock.calls) {
        assert.equal(entry.arguments.length, 1)
        const record = JSON.parse(String(entry.arguments[0]))
        assert.deepEqual(Object.keys(record).sort(), ['duration', 'requestId', 'route', 'status'])
        assert.match(record.requestId, /^[0-9a-f-]{36}$/)
        assert.ok(Number.isInteger(record.duration) && record.duration >= 0)
        assert.ok(
          Object.values(routes).some((route) => route.method + ' ' + route.path === record.route),
        )
        statuses.add(record.status)
      }
      for (const status of [200, 201, 401, 403, 409]) assert.ok(statuses.has(status))
      t.diagnostic(
        logs.mock.calls.length +
          ' local handler log entries checked for allowed fields and fixed routes',
      )
      t.diagnostic(scans + ' authenticated workflow and login layout/axe scans passed')
    } catch (error) {
      await capture('failure')
      t.diagnostic((await page.locator('body').innerText()).slice(0, 450))
      throw error
    }
  },
)
