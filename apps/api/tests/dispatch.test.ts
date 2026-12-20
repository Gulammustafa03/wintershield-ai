import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  demoScenarioSchema,
  reservationSchema,
  transitionSchema,
  type Dispatch,
  type Reservation,
  type Receipt,
} from '@wintershield/contracts'
import seed from '../../../fixtures/demo-v1.json'
import { isWriteConflict, type DispatchStore } from '../src/db/dispatch'
import { fixtureRepository } from '../src/db/repository'
import { transaction } from '../src/db/transaction'
import { DispatchError, reserve, transition, type DispatchInputs } from '../src/domain/dispatch'
import { createHandler } from '../src/handler'
import type { Request } from '../src/routes/http'
import { identity } from '../src/services/dispatch'

const demo = demoScenarioSchema.parse(seed)
const state: DispatchInputs = {
  meta: demo.meta,
  site: demo.shelters[0]!,
  stock: demo.stock,
  weather: demo.weather[0],
}
const now = Date.parse(demo.meta.updatedAt)
const id = randomUUID(),
  key = randomUUID()
const expected = { stockVersion: 1, scenarioVersion: 1, shelterVersion: 1, weatherVersion: 1 }
const input: Reservation = { scenarioId: 'demo-v1', shelterId: 'A', qty: 60, expected }
const create = (patch: Partial<Reservation> = {}, snapshot = state) =>
  reserve({ ...input, ...patch }, snapshot, id, 'coordinator-a', now, 6000)
const created = create()
const path = '/v1/dispatches'
const movePath = path + '/' + id + '/transition'
const event = (body: unknown = input, rawPath = path): Request => ({
  rawPath,
  body: JSON.stringify(body),
  headers: { 'idempotency-key': key, 'content-type': 'application/json' },
  requestContext: {
    http: { method: 'POST' },
    authorizer: {
      jwt: {
        claims: { sub: 'coordinator-a', token_use: 'access', 'cognito:groups': ['coordinator'] },
        scopes: ['wintershield/dispatch'],
      },
    },
  },
})
const context = { awsRequestId: 'example-request' }
const execute = (request: Request, factory = vi.fn(() => fixtureRepository(demo))) =>
  createHandler(factory)(request, context)

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('strict dispatch contracts', () => {
  it.each([
    ...[0, -1, 0.1, Number.MAX_SAFE_INTEGER + 1, 1_000_000_001, '60', null].map((qty) => ({ qty })),
    { scenarioId: 'other' },
    { shelterId: 'X' },
    { actorId: 'spoofed' },
    { actorSub: 'spoofed' },
    { status: 'RESERVED' },
    { riskScore: 90 },
    { available: 100 },
    { whatIf: { available: 100 } },
    { expected: {} },
    { expected: { ...expected, weatherVersion: null } },
    { expected: { ...expected, stockVersion: 0 } },
    { expected: { ...expected, extra: 1 } },
  ])('rejects invalid reservations before opening the repository %j', async (patch) => {
    const factory = vi.fn(() => fixtureRepository(demo))
    const body = { ...input, ...patch }
    expect(reservationSchema.safeParse(body).success).toBe(false)
    expect((await execute(event(body), factory)).statusCode).toBe(400)
    expect(factory).not.toHaveBeenCalled()
  })
  it.each([
    { toStatus: 'UNKNOWN', expectedVersion: 1 },
    { toStatus: 'DELIVERED', expectedVersion: 0 },
    { toStatus: 'CANCELLED', expectedVersion: 1, actorSub: 'spoofed' },
    { toStatus: 'IN_TRANSIT', qty: 1, expectedVersion: 1 },
  ])('rejects invalid transitions %j', async (body) => {
    expect(transitionSchema.safeParse(body).success).toBe(false)
    expect((await execute(event(body, movePath))).statusCode).toBe(400)
  })
  it.each(['', 'invalid', key + ',' + key])(
    'requires one UUID idempotency key (%s)',
    async (value) => {
      const req = event()
      req.headers!['idempotency-key'] = value
      expect((await execute(req)).statusCode).toBe(400)
    },
  )
  it('rejects a missing key, duplicate casing, non-JSON body and an invalid dispatch ID', async () => {
    const missing = event()
    delete missing.headers!['idempotency-key']
    const duplicate = event()
    duplicate.headers!['Idempotency-Key'] = key
    const wrong = event()
    wrong.headers!['content-type'] = 'text/plain'
    for (const bad of [
      missing,
      duplicate,
      wrong,
      event({ toStatus: 'IN_TRANSIT', expectedVersion: 1 }, path + '/arbitrary/transition'),
    ]) {
      expect((await execute(bad)).statusCode).toBe(400)
    }
  })
  it.each([path, movePath, '/v1/activity'])(
    'uses only the gateway identity on %s',
    async (rawPath) => {
      const request = event(input, rawPath)
      if (rawPath === '/v1/activity') request.requestContext.http.method = 'GET'
      const factory = vi.fn(() => fixtureRepository(demo))
      const claims = request.requestContext.authorizer!.jwt.claims
      claims['cognito:groups'] = 'not-coordinator'
      expect((await execute(request, factory)).statusCode).toBe(403)
      claims['cognito:groups'] = ['coordinator']
      claims.sub = 'invalid#actor'
      expect((await execute(request, factory)).statusCode).toBe(401)
      delete request.requestContext.authorizer
      request.headers!.authorization = 'spoofed'
      expect((await execute(request, factory)).statusCode).toBe(401)
      expect(factory).not.toHaveBeenCalled()
    },
  )
  it.each([
    [path, { limit: '0' }],
    [path, { limit: '51' }],
    [path, { status: 'UNKNOWN' }],
    [path, { cursor: 'AUDIT#123' }],
    ['/v1/activity', { cursor: id }],
    ['/v1/activity', { status: 'RESERVED' }],
  ] as const)('guards list parameters on %s %j', async (rawPath, query) => {
    const req = event(undefined, rawPath)
    delete req.body
    req.requestContext.http.method = 'GET'
    req.queryStringParameters = query
    expect((await execute(req)).statusCode).toBe(400)
  })
})

describe('dispatch invariants', () => {
  it.each(Object.keys(expected))('rejects an old %s', (version) => {
    expect(() => create({ expected: { ...expected, [version]: 2 } })).toThrow(DispatchError)
  })
  it('revalidates current stock, gap and weather without using browser calculations', () => {
    expect(() => create({ qty: 61 })).toThrow(DispatchError)
    expect(() => create({}, { ...state, stock: { ...state.stock, available: 59 } })).toThrow(
      DispatchError,
    )
    expect(() => create({}, { ...state, site: { ...state.site, reserved: 1 } })).toThrow(
      DispatchError,
    )
    expect(() => create({}, { ...state, weather: undefined })).toThrow(DispatchError)
    expect(() =>
      create(
        {},
        {
          ...state,
          meta: { ...state.meta, mode: 'LIVE' },
          weather: {
            ...state.weather!,
            mode: 'LIVE',
            source: 'provider',
            fetchedAt: new Date(now - 6001).toISOString(),
          },
        },
      ),
    ).toThrow(DispatchError)
    expect(create({ qty: 25 }).stock?.after.available).toBe(75)
  })
  it.each(['RESERVED', 'IN_TRANSIT', 'CANCELLED', 'DELIVERED'] as const)(
    'enforces the full transition matrix from %s',
    (status) => {
      const from: Dispatch = { ...created.next, status }
      const snapshot = { ...state, site: created.site!.after, stock: created.stock!.after }
      for (const toStatus of ['RESERVED', 'IN_TRANSIT', 'CANCELLED', 'DELIVERED'] as const) {
        const run = () => transition({ toStatus, expectedVersion: 1 }, from, snapshot, now + 1)
        if (
          (status === 'RESERVED' && ['CANCELLED', 'IN_TRANSIT'].includes(toStatus)) ||
          (status === 'IN_TRANSIT' && toStatus === 'DELIVERED')
        ) {
          expect(run().next).toMatchObject({ status: toStatus, version: 2 })
        } else expect(run).toThrow(DispatchError)
      }
    },
  )
  it('rejects inconsistent counters, version overflow and stale transitions', () => {
    const previous = created.next
    const cancel = { toStatus: 'CANCELLED' as const, expectedVersion: 1 }
    expect(() => transition(cancel, previous, state, now)).toThrow(DispatchError)
    expect(() =>
      transition(cancel, previous, { ...state, site: created.site!.after }, now),
    ).toThrow(DispatchError)
    expect(() => transition({ ...cancel, expectedVersion: 2 }, previous, state, now)).toThrow(
      DispatchError,
    )
    expect(() =>
      transition(
        { toStatus: 'IN_TRANSIT', expectedVersion: Number.MAX_SAFE_INTEGER },
        { ...previous, version: Number.MAX_SAFE_INTEGER },
        undefined,
        now,
      ),
    ).toThrow(DispatchError)
  })
  it('writes each key once with conditions, a unique audit record and a key-bound receipt', () => {
    const body = identity({ kind: 'reserve', body: input }, 'coordinator-a')
    const receipt: Receipt = {
      ...body,
      resultId: id,
      resultStatus: 201,
      result: created.next,
      expiresAt: 1,
    }
    const items = transaction(
      'table',
      created,
      {
        id: randomUUID(),
        at: created.next.createdAt,
        action: 'RESERVE',
        actorSub: 'coordinator-a',
        dispatchId: id,
        shelterId: 'A',
        qty: 60,
        requestId: 'example-request',
        beforeStatus: null,
        afterStatus: 'RESERVED',
      },
      key,
      receipt,
    ).TransactItems!
    expect(items).toHaveLength(7)
    const keys = items.map((item) => {
      const record = item.Update?.Key ?? item.Put?.Item ?? item.ConditionCheck?.Key
      if (item.Put) expect(item.Put.ConditionExpression).toBe('attribute_not_exists(PK)')
      else
        expect(
          item.Update?.ConditionExpression ?? item.ConditionCheck?.ConditionExpression,
        ).toBeTruthy()
      return record?.PK + '/' + record?.SK
    })
    expect(new Set(keys).size).toBe(7)
    expect(keys).toContain('IDEMP#coordinator-a/KEY#' + key)
    expect(items.filter((i) => i.Put?.Item?.expiresAt)).toHaveLength(1)
  })
  it('binds replay to the specific route, dispatch ID and verified actor', () => {
    const command = {
      kind: 'transition' as const,
      id,
      body: { toStatus: 'IN_TRANSIT' as const, expectedVersion: 1 },
    }
    const digest = identity(command, 'a').requestHash
    expect(identity(command, 'b').requestHash).not.toBe(digest)
    expect(identity({ ...command, id: randomUUID() }, 'a').requestHash).not.toBe(digest)
  })
})

describe('receipt lookup and failure classification', () => {
  function store(): DispatchStore {
    return {
      receipt: vi.fn(async () => null),
      inputs: async () => state,
      dispatch: async () => null,
      commit: vi.fn(async () => {
        throw new Error('private service detail')
      }),
      list: async () => ({ items: [], nextCursor: null }),
      activity: async () => ({ items: [], nextCursor: null }),
    }
  }
  it('checks for a receipt before and after a service failure and returns a sanitized 503', async () => {
    const dispatches = store()
    const result = await execute(
      event(),
      vi.fn(() => ({ ...fixtureRepository(demo), dispatches })),
    )
    expect(result.statusCode).toBe(503)
    expect(result.body).not.toContain('private')
    expect(dispatches.receipt).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toMatch(
      /private|coordinator-a|idempotency/i,
    )
  })
  it('refuses changed requests with an expired but retained receipt', async () => {
    const dispatches = store()
    dispatches.receipt = async () => ({
      ...identity({ kind: 'reserve', body: input }, 'coordinator-a'),
      result: created.next,
      resultStatus: 201,
      resultId: id,
      expiresAt: 1,
    })
    const result = await execute(
      event({ ...input, qty: 1 }),
      vi.fn(() => ({ ...fixtureRepository(demo), dispatches })),
    )
    expect(result.statusCode).toBe(409)
    expect(dispatches.commit).not.toHaveBeenCalled()
  })
  it('returns a safe missing record response for unknown dispatch IDs', async () => {
    const result = await execute(
      event({ toStatus: 'IN_TRANSIT', expectedVersion: 1 }, movePath),
      vi.fn(() => ({ ...fixtureRepository(demo), dispatches: store() })),
    )
    expect(result.statusCode).toBe(404)
  })
  it.each([
    ['ConditionalCheckFailed', true],
    ['TransactionConflict', true],
    ['ProvisionedThroughputExceeded', false],
    ['ThrottlingError', false],
    ['ValidationError', false],
    ['None', false],
  ] as const)('classifies transaction cancellation %s', (Code, conflict) => {
    const error = Object.assign(new Error('cancelled'), {
      name: 'TransactionCanceledException',
      CancellationReasons: [{ Code: 'None' }, { Code }],
    })
    expect(isWriteConflict(error)).toBe(conflict)
  })
})
