import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { argv, env } from 'node:process'
import { URL, pathToFileURL } from 'node:url'
import { healthResponseSchema } from '@wintershield/contracts'

const bundle = pathToFileURL(argv[2] ?? 'apps/api/dist/handler.mjs')
const devOnly = /Yamuna Community Hall|SCENARIO#demo-v1|x-wintershield-scenario|VITE_SCENARIO_MODE/
assert.doesNotMatch(await readFile(bundle, 'utf8'), devOnly)
const client = new URL('../apps/web/dist/assets/', import.meta.url)
const scripts = (await readdir(client)).filter((file) => file.endsWith('.js'))
assert.ok(scripts.length, 'Missing web build')
for (const script of scripts) {
  assert.doesNotMatch(await readFile(new URL(script, client), 'utf8'), devOnly)
}
const { handler } = await import(bundle.href)
const response = await handler(
  { rawPath: '/health', requestContext: { http: { method: 'GET' } } },
  { awsRequestId: 'local-artifact-check' },
)
assert.equal(response.statusCode, 200)
const body = healthResponseSchema.parse(JSON.parse(response.body))
assert.equal(body.requestId, 'local-artifact-check')
// The production handler must reject an unverified request without trying AWS.
const privateCheck = await handler(
  { rawPath: '/v1/dashboard', requestContext: { http: { method: 'GET' } } },
  { awsRequestId: 'local-private-check' },
)
assert.equal(privateCheck.statusCode, env.TABLE_NAME ? 401 : 404)
