import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InMemoryWebStorage } from 'oidc-client-ts'
import { demoScenarioSchema, type Pending } from '@wintershield/contracts'
import seed from '../../../fixtures/demo-v1.json'
import { fixtureRepository } from '../../api/src/db/repository'
import { createHandler } from '../../api/src/handler'
import { validateSettings } from '../src/auth/config'
import { coordinatorApi, retryStore } from '../src/features/workflow/api'

const origin = 'https://room.example.test'
const base = 'https://api.example.test'
const env = {
  VITE_API_URL: base,
  VITE_REDIRECT_URI: origin + '/',
  VITE_COGNITO_CLIENT_ID: 'client',
  VITE_COGNITO_DOMAIN: 'https://wintershield-example.auth.ap-south-1.amazoncognito.com',
  VITE_COGNITO_ISSUER: 'https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_test',
}
const demo = demoScenarioSchema.parse(seed)
const signal = new AbortController().signal
const session = { subject: 'test', expires: Date.now() + 900000, access: randomUUID() }
const api = coordinatorApi(base, session)
const command: Pending = {
  key: randomUUID(),
  action: {
    kind: 'transition',
    id: randomUUID(),
    body: { toStatus: 'IN_TRANSIT', expectedVersion: 1 },
  },
}

afterEach(() => vi.unstubAllGlobals())

describe('coordinator client', () => {
  it('accepts a same-origin callback with a secure API and valid public client configuration', () => {
    expect(validateSettings(env, origin)).toMatchObject({ api: base, logout: origin + '/' })
  })
  it.each([
    { VITE_REDIRECT_URI: 'https://other.example.test/' },
    { VITE_REDIRECT_URI: origin + '/?external=1' },
    { VITE_LOGOUT_URI: origin + '/#/dispatches' },
    { VITE_API_URL: 'http://api.example.test' },
    { VITE_API_URL: 'https://other.example.test@host' },
    { VITE_COGNITO_DOMAIN: 'https://other.example.test' },
    { VITE_COGNITO_CLIENT_ID: '' },
    { VITE_COGNITO_ISSUER: 'https://example.test' },
  ])('fails closed on invalid settings %j', (patch) => {
    expect(validateSettings({ ...env, ...patch }, origin)).toBeNull()
  })
  it('keeps pending keys scoped to one actor and API, excluding credentials', () => {
    const storage = new InMemoryWebStorage()
    const slot = retryStore(storage, base, session.subject)
    slot.write(command)
    expect(retryStore(storage, base, 'another').read()).toBeNull()
    expect(retryStore(storage, origin, session.subject).read()).toBeNull()
    expect(retryStore(storage, base, session.subject).read()).toEqual(command)
    expect(JSON.stringify(storage)).not.toContain(session.access)
    expect(() => slot.write({ ...command, key: 'invalid' })).toThrow()
    slot.clear()
    expect(slot.read()).toBeNull()
  })
  it('does not send an expired session or a caller-provided path', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await expect(
      coordinatorApi(base, { ...session, expires: 0 }).activity(signal),
    ).rejects.toMatchObject({ status: 401 })
    await expect(
      api.send(
        {
          ...command,
          action: {
            kind: 'transition',
            id: '../dashboard',
            body: { expectedVersion: 1, toStatus: 'CANCELLED' },
          },
        },
        signal,
      ),
    ).rejects.toThrow()
    expect(fetch).not.toHaveBeenCalled()
  })
  it.each([400, 401, 403, 409, 429, 503])(
    'preserves HTTP %i without exposing provider messages',
    async (status) => {
      const fetch = vi.fn(async () => new Response('private error', { status }))
      vi.stubGlobal('fetch', fetch)
      await expect(api.send(command, signal)).rejects.toMatchObject({
        status,
        message: 'Coordinator request failed',
      })
      expect(fetch).toHaveBeenCalledWith(
        expect.stringMatching(/\/transition$/),
        expect.objectContaining({
          redirect: 'error',
          cache: 'no-store',
          credentials: 'omit',
          headers: {
            Authorization: 'Bearer ' + session.access,
            'Content-Type': 'application/json',
            'Idempotency-Key': command.key,
          },
        }),
      )
    },
  )
  it('rejects malformed API data', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ data: { items: [] } }))
    await expect(api.activity(signal)).rejects.toThrow()
  })
})

describe('authoritative proposals', () => {
  function wire(stale = false, missing = false) {
    const repo = fixtureRepository(demo)
    const handler = createHandler(() => ({
      ...repo,
      read: async () => ({ ...demo, weather: missing ? demo.weather.slice(1) : demo.weather }),
    }))
    vi.stubGlobal('fetch', async (url: string, request: RequestInit) => {
      const result = await handler(
        {
          rawPath: new URL(url).pathname,
          requestContext: {
            http: { method: request.method! },
            authorizer: {
              jwt: {
                claims: { sub: 'tester', token_use: 'access', 'cognito:groups': ['coordinator'] },
                scopes: ['wintershield/dispatch'],
              },
            },
          },
          ...(request.body
            ? { body: String(request.body), headers: { 'content-type': 'application/json' } }
            : {}),
        },
        { awsRequestId: randomUUID() },
      )
      const payload = JSON.parse(result.body)
      if (stale && payload.data.ranked) payload.data.ranked[0].versions.shelterVersion++
      return Response.json(payload, { status: result.statusCode })
    })
  }
  it('reserves from reviewed versions and omits zero quantities', async () => {
    wire()
    const data = await api.snapshot(signal)
    expect(data.sites.map((site) => site.reservation?.qty)).toEqual([60, 40, undefined])
    expect(data.sites[0]?.reservation?.expected).toEqual({
      stockVersion: 1,
      shelterVersion: 1,
      scenarioVersion: 1,
      weatherVersion: 1,
    })
  })
  it('never enables simulated reservations', async () => {
    wire()
    const data = await api.snapshot(signal, { available: 15, minCByShelter: { C: -2 } })
    expect(data.proposed).toBe(15)
    expect(data.sites.every((site) => !site.reservation)).toBe(true)
  })
  it('blocks missing evidence instead of substituting a forecast', async () => {
    wire(false, true)
    const data = await api.snapshot(signal)
    expect(data.reviewRequired).toBe(true)
    expect(data.sites.find((site) => site.shelterId === 'A')?.weather.minC).toBeNull()
    expect(data.sites.every((site) => !site.reservation)).toBe(true)
  })
  it('rejects a mixed dashboard and preview revision', async () => {
    wire(true)
    await expect(api.snapshot(signal)).rejects.toThrow('Snapshot changed')
  })
})
