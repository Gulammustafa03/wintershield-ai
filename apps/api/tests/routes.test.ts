import { afterEach, describe, expect, it, vi } from 'vitest'
import { demoScenarioSchema, previewRequestSchema, scenarioSchema } from '@wintershield/contracts'
import seed from '../../../fixtures/demo-v1.json'
import { fixtureRepository, type ScenarioRepository } from '../src/db/repository'
import { createHandler } from '../src/handler'
import type { Request } from '../src/routes/scenario'

const demo = demoScenarioSchema.parse(seed)
const factory = vi.fn(() => fixtureRepository(demo))
const handler = createHandler(factory)
const context = { awsRequestId: 'verified-request' }
function event(rawPath: string, body?: object): Request {
  return {
    rawPath,
    requestContext: {
      http: { method: body ? 'POST' : 'GET' },
      authorizer: {
        jwt: {
          claims: { sub: 'test', 'cognito:groups': ['coordinator'], token_use: 'access' },
          scopes: ['wintershield/dispatch'],
        },
      },
    },
    ...(body && { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
  }
}
const input = { scenarioId: 'demo-v1' }
const dashboard = '/v1/dashboard'
const shelters = '/v1/shelters'
const plan = '/v1/plans/preview'
afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('private read routes', () => {
  it.each([[], ['openid'], ['wintershield/dispatch-extra']])(
    'denies insufficient access scopes',
    async (...scopes) => {
      const request = event(dashboard)
      request.requestContext.authorizer!.jwt.scopes = scopes
      expect((await handler(request, context)).statusCode).toBe(403)
      expect(factory).not.toHaveBeenCalled()
    },
  )
  it.each([dashboard, shelters, plan])(
    'checks the verified context before any read on %s',
    async (path) => {
      const request = event(path, path === plan ? input : undefined)
      request.headers = { authorization: 'untrusted', 'cognito:groups': 'coordinator' }
      const claims = request.requestContext.authorizer!.jwt.claims
      claims['cognito:groups'] = 'not-coordinator'
      expect((await handler(request, context)).statusCode).toBe(403)
      claims['cognito:groups'] = '[coordinator]'
      claims.token_use = 'id'
      expect((await handler(request, context)).statusCode).toBe(401)
      delete request.requestContext.authorizer
      expect((await handler(request, context)).statusCode).toBe(401)
      expect(factory).not.toHaveBeenCalled()
    },
  )
  it('returns derived totals, per-site evidence and source versions', async () => {
    const res = await handler(event(dashboard), context)
    expect(res.statusCode).toBe(200)
    const { data, requestId } = JSON.parse(res.body)
    expect(requestId).toBe(context.awsRequestId)
    expect(data.totals).toEqual({
      requested: 150,
      reserved: 0,
      delivered: 0,
      available: 100,
      outstanding: 150,
    })
    expect(data.shelters[0]).toMatchObject({
      weather: { source: 'SYNTHETIC' },
      versions: { stockVersion: 1, shelterVersion: 1 },
      score: 69,
      gap: 60,
    })
    expect(res.body).not.toContain('SCENARIO#')
  })
  it('uses a bounded shelter page with a validated cursor', async () => {
    const first = await handler(
      { ...event(shelters), queryStringParameters: { limit: '1' } },
      context,
    )
    expect(JSON.parse(first.body).data).toMatchObject({
      mode: 'SCENARIO',
      items: [{ shelterId: 'A' }],
      nextCursor: 'A',
    })
    const next = await handler(
      { ...event(shelters), queryStringParameters: { cursor: 'A' } },
      context,
    )
    expect(JSON.parse(next.body).data).toMatchObject({
      items: [{ shelterId: 'B' }, { shelterId: 'C' }],
      nextCursor: null,
    })
  })
  it.each([
    { limit: '4' },
    { limit: '0' },
    { limit: '1.5' },
    { cursor: 'AUDIT#1' },
    { other: 'a' },
  ])('rejects invalid pages %j', async (queryStringParameters) => {
    expect((await handler({ ...event(shelters), queryStringParameters }, context)).statusCode).toBe(
      400,
    )
    expect(factory).not.toHaveBeenCalled()
  })
  it('returns a normal and a hypothetical preview without side effects', async () => {
    const store = fixtureRepository(demo)
    const run = createHandler(() => store)
    const normal = await run(event(plan, input), context)
    expect(JSON.parse(normal.body).data).toMatchObject({ unmetAfter: 50, whatIf: false })
    const changed = await run(event(plan, { ...input, whatIf: { available: 0 } }), context)
    expect(JSON.parse(changed.body).data).toMatchObject({
      unmetAfter: 150,
      reservable: false,
      whatIf: true,
    })
    expect(await store.read()).toEqual(demo)
  })
  it.each([
    {},
    { scenarioId: 'other' },
    { ...input, actorId: 'claimed' },
    { ...input, score: 100 },
    { ...input, whatIf: {} },
    ...[-1, 1.1, 1e20, '5', null].map((available) => ({ ...input, whatIf: { available } })),
    ...[{ D: 5 }, { A: 71 }, { A: '12' }, {}].map((minCByShelter) => ({
      ...input,
      whatIf: { minCByShelter },
    })),
  ])('rejects invalid input %j before reading scenario data', async (payload) => {
    expect(previewRequestSchema.safeParse(payload).success).toBe(false)
    expect((await handler(event(plan, payload), context)).statusCode).toBe(400)
    expect(factory).not.toHaveBeenCalled()
  })
  it('rejects malformed, oversized or encoded JSON', async () => {
    for (const patch of [
      { body: '{' },
      { body: ' '.repeat(4097) },
      { isBase64Encoded: true },
      { headers: { 'content-type': 'text/plain' } },
    ]) {
      expect((await handler({ ...event(plan, input), ...patch }, context)).statusCode).toBe(400)
    }
  })
  it('returns safe errors for unavailable data and never logs inputs', async () => {
    const logger = vi.spyOn(console, 'info').mockImplementation(() => {})
    const store: ScenarioRepository = fixtureRepository(demo)
    store.read = async () => null
    const run = createHandler(() => store)
    expect((await run(event(dashboard), context)).statusCode).toBe(404)
    store.read = async () => {
      throw new Error('private exception')
    }
    const failure = await run(event(plan, input), context)
    expect(failure.statusCode).toBe(503)
    expect(failure.body).not.toContain('private')
    expect(JSON.parse(failure.body).requestId).toBe('verified-request')
    expect(JSON.stringify(logger.mock.calls)).not.toMatch(/private|demo-v1|coordinator/)
  })
  it('rejects inconsistent, unbounded and mislabeled stored data', () => {
    expect(
      scenarioSchema.safeParse({
        ...demo,
        weather: demo.weather.map((w) => ({ ...w, mode: 'LIVE' })),
      }).success,
    ).toBe(false)
    expect(
      scenarioSchema.safeParse({ ...demo, stock: { ...demo.stock, available: 1e20 } }).success,
    ).toBe(false)
    expect(scenarioSchema.safeParse({ ...demo, shelters: demo.shelters.slice(0, 2) }).success).toBe(
      false,
    )
  })
})
