import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { zipSync, unzipSync } from 'fflate'
import { validateSettings, type Settings } from '../apps/web/src/auth/settings.ts'

// Consume only public CloudFormation outputs. Never copy the source file into the site.
export function stackSettings(input: unknown): Settings {
  assert.ok(Array.isArray(input), 'Expected a CloudFormation Outputs array')
  const outputs = new Map<string, string>()
  for (const item of input) {
    assert.ok(
      item && typeof item.OutputKey === 'string' && typeof item.OutputValue === 'string',
      'Malformed stack output',
    )
    assert.ok(!outputs.has(item.OutputKey), 'Duplicate stack output')
    outputs.set(item.OutputKey, item.OutputValue)
  }
  const origin = outputs.get('WebOrigin')
  assert.ok(origin?.startsWith('https://') && origin, 'Set the exact HTTPS hosting origin first')
  const settings = validateSettings(
    {
      VITE_API_URL: outputs.get('ApiUrl'),
      VITE_COGNITO_CLIENT_ID: outputs.get('CognitoClientId'),
      VITE_COGNITO_ISSUER: outputs.get('CognitoIssuer'),
      VITE_COGNITO_DOMAIN: outputs.get('CognitoDomain'),
      VITE_REDIRECT_URI: outputs.get('RedirectUri'),
      VITE_LOGOUT_URI: outputs.get('LogoutUri'),
    },
    origin,
  )
  assert.ok(
    settings && settings.logout === outputs.get('LogoutUri'),
    'Invalid public settings or mismatched return URLs',
  )
  const region = /^https:\/\/[a-z0-9]+\.execute-api\.([a-z0-9-]+)\.amazonaws\.com$/.exec(
    settings.api,
  )?.[1]
  const pool = outputs.get('PoolId')
  assert.ok(
    region &&
      pool?.startsWith(region + '_') &&
      settings.issuer === 'https://cognito-idp.' + region + '.amazonaws.com/' + pool &&
      settings.domain.endsWith('.auth.' + region + '.amazoncognito.com'),
    'Inconsistent API, issuer or login domain',
  )
  return settings
}

export const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')

export function archive(entries: Record<string, Uint8Array>) {
  const files: Record<string, Uint8Array> = {}
  for (const path of Object.keys(entries).sort()) {
    assert.ok(
      /^(?:assets\/|ApiFunction\/)?[a-zA-Z0-9_-]+\.(?:html|m?js|css|svg|json|yaml)$/.test(path),
      'Unexpected file in release',
    )
    const body = entries[path]!
    assert.ok(body.length > 0, 'Empty artifact')
    const content = Buffer.from(body).toString('utf8')
    if (
      /(?:AKIA|ASIA)[0-9A-Z]{16}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|local-test-coordinator|Complete test sign-in/.test(
        content,
      )
    )
      throw new Error('Refusing private or test content')
    files[path] = body
  }
  // Use a fixed ZIP timestamp so identical builds have reproducible checksums.
  const bytes = zipSync(files, { level: 6, mtime: new Date(2000, 0, 1) })
  const decoded = unzipSync(bytes)
  assert.deepEqual(Object.keys(decoded).sort(), Object.keys(files))
  for (const path of Object.keys(files)) assert.equal(digest(decoded[path]!), digest(files[path]!))
  return bytes
}

export async function buildWebArchive(target: 'setup' | 'demo' | Settings) {
  const { build } = await import('vite')
  const config = typeof target === 'object' ? target : null
  const demo = target === 'demo'
  const env = {
    VITE_COGNITO_CLIENT_ID: config?.client ?? '',
    VITE_COGNITO_ISSUER: config?.issuer ?? '',
    VITE_COGNITO_DOMAIN: config?.domain ?? '',
    VITE_API_URL: config?.api ?? '',
    VITE_REDIRECT_URI: config?.redirect ?? '',
    VITE_LOGOUT_URI: config?.logout ?? '',
    VITE_STATIC_OFFLINE: config ? 'false' : 'true',
    VITE_SCENARIO_MODE: 'false',
  }
  const result = await build({
    root: resolve('apps/web'),
    mode: demo ? 'demo' : 'production',
    envFile: false,
    logLevel: 'error',
    define: Object.fromEntries(
      Object.entries(env).map(([key, v]) => ['import.meta.env.' + key, JSON.stringify(v)]),
    ),
    build: { write: false, sourcemap: false },
  })
  assert.ok(!Array.isArray(result) && 'output' in result)
  const files: Record<string, Uint8Array> = {}
  for (const item of result.output) {
    const body = Buffer.from(item.type === 'asset' ? item.source : item.code)
    if (item.fileName !== 'index.html' && !/^assets\/[\w-]+\.(js|css)$/.test(item.fileName)) {
      assert.ok(
        demo && /^assets\/demo-v1-[\w-]+\.json$/.test(item.fileName),
        'Unexpected static asset',
      )
    }
    if (!demo) assert.ok(!body.includes('Yamuna Community Hall'), 'Fixture in standard web build')
    files[item.fileName] = body
  }
  for (const name of ['shield.svg', 'ridge.svg', 'winter-night.svg'])
    files[name] = await readFile('apps/web/public/' + name)
  assert.ok(files['index.html'], 'Missing root index')
  assert.equal(
    Object.keys(files).some((k) => k.endsWith('.json')),
    demo,
  )
  return archive(files)
}

export async function buildSamArchive() {
  const root = '.aws-sam/build/'
  const template = await readFile(root + 'template.yaml')
  const handler = await readFile(root + 'ApiFunction/handler.mjs')
  assert.match(template.toString(), /^\s*CodeUri: ApiFunction\/?\s*$/m)
  assert.equal(
    digest(handler),
    digest(await readFile('apps/api/dist/handler.mjs')),
    'Stale SAM handler',
  )
  return archive({ 'template.yaml': template, 'ApiFunction/handler.mjs': handler })
}
