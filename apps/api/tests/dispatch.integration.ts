import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { TestContext } from 'node:test'
import { QueryCommand, UpdateCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import {
  partition,
  dispatchSchema,
  activitySchema,
  type Dispatch,
  type ShelterId,
} from '@wintershield/contracts'
import seed from '../../../fixtures/demo-v1.json' with { type: 'json' }
import { dynamoRepository } from '../src/db/dynamo.ts'
import { seedScenario } from '../src/db/seed.ts'
import { createHandler } from '../src/handler.ts'
import type { Request } from '../src/routes/http.ts'

const base = '/v1/dispatches'
const activity = '/v1/activity'
const expected = { stockVersion: 1, shelterVersion: 1, weatherVersion: 1, scenarioVersion: 1 }
const reserve = (shelterId: ShelterId = 'A', qty = 60) => ({
  scenarioId: 'demo-v1',
  shelterId,
  qty,
  expected,
})
const transition = (id: string) => base + '/' + id + '/transition'
const move = (toStatus: string, expectedVersion: number) => ({ toStatus, expectedVersion })

// Synchronize only the two pre-reads. All reads, conditional writes and replays go to DynamoDB Local.
function synchronizePreReads<Id, Result>(read: (id: Id) => Promise<Result>) {
  let release!: () => void
  let readers = 0
  const barrier = new Promise<void>((resolve) => {
    release = resolve
  })
  return async (id: Id) => {
    const state = await read(id)
    if (++readers === 2) release()
    await barrier
    return state
  }
}

export async function checkDispatches(
  t: TestContext,
  client: DynamoDBDocumentClient,
  create: (name: string) => Promise<void>,
) {
  async function fixture() {
    const table = 'dispatch-' + randomUUID()
    await create(table)
    await seedScenario(client, table, seed)
    const repository = dynamoRepository(client, table)
    const store = repository.dispatches!
    let clock = Date.parse(seed.meta.updatedAt)
    const handler = createHandler(
      () => repository,
      () => ++clock,
    )
    async function request(
      path: string,
      body?: object,
      key: string = randomUUID(),
      actor = 'operator-one',
      query: Record<string, string> = {},
    ) {
      const event: Request = {
        rawPath: path,
        requestContext: {
          http: { method: body ? 'POST' : 'GET' },
          authorizer: {
            jwt: {
              claims: { sub: actor, token_use: 'access', 'cognito:groups': ['coordinator'] },
              scopes: ['wintershield/dispatch'],
            },
          },
        },
        queryStringParameters: query,
        ...(body && {
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
          body: JSON.stringify(body),
        }),
      }
      const awsRequestId = randomUUID()
      const response = await handler(event, { awsRequestId })
      const result = JSON.parse(response.body)
      assert.equal(result.requestId, awsRequestId)
      return {
        status: response.statusCode,
        data: result.data,
        error: result.error,
        requestId: result.requestId,
      }
    }
    async function rows(pk: string = partition) {
      const result = await client.send(
        new QueryCommand({
          TableName: table,
          KeyConditionExpression: 'PK=:pk',
          ExpressionAttributeValues: { ':pk': pk },
          ConsistentRead: true,
        }),
      )
      assert.equal(result.LastEvaluatedKey, undefined)
      return result.Items ?? []
    }
    async function reconcile() {
      const current = await repository.read()
      assert.ok(current)
      const dispatches = (await store.list({})).items
      const quantity = (status: Dispatch['status'], id?: ShelterId) =>
        dispatches
          .filter((d) => d.status === status && (!id || d.shelterId === id))
          .reduce((n, d) => n + d.qty, 0)
      const active = (id?: ShelterId) => quantity('RESERVED', id) + quantity('IN_TRANSIT', id)
      assert.ok(current.stock.available >= 0)
      assert.equal(
        current.stock.initialStock,
        current.stock.available + active() + quantity('DELIVERED'),
      )
      for (const site of current.shelters) {
        const id = site.SK.slice('SHELTER#'.length) as ShelterId
        assert.equal(site.reserved, active(id))
        assert.equal(site.delivered, quantity('DELIVERED', id))
        assert.ok(site.requested >= site.reserved + site.delivered)
      }
      return current
    }
    return { store, table, request, rows, reconcile }
  }

  await t.test('A60 and B50 compete at stock version 1: exactly one 201 and one 409', async () => {
    const { store, request, rows, reconcile } = await fixture()
    store.inputs = synchronizePreReads(store.inputs)
    const results = await Promise.all([request(base, reserve()), request(base, reserve('B', 50))])
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409])
    const winner = dispatchSchema.parse(results.find((r) => r.status === 201)?.data)
    assert.equal((await reconcile()).stock.available, 100 - winner.qty)
    const before = await rows()
    assert.equal(before.filter((row) => row.SK.startsWith('DISPATCH#')).length, 1)
    assert.equal(before.filter((row) => row.SK.startsWith('AUDIT#')).length, 1)
    assert.equal((await rows('IDEMP#operator-one')).length, 1)
    assert.equal((await request(base, reserve('C', 1))).status, 409)
    assert.deepEqual(await rows(), before)
  })

  await t.test(
    'concurrent retries share a durable 201 and bind the key to actor, route and normalized body',
    async () => {
      const { request, store, rows, reconcile } = await fixture()
      store.inputs = synchronizePreReads(store.inputs)
      const key = randomUUID()
      const [one, two] = await Promise.all([
        request(base, reserve(), key),
        request(base, reserve(), key),
      ])
      assert.equal(one.status, 201)
      assert.equal(two.status, 201)
      assert.deepEqual(one.data, two.data)
      assert.notEqual(one.requestId, two.requestId)
      const reordered = { expected, qty: 60, shelterId: 'A', scenarioId: 'demo-v1' }
      assert.deepEqual((await request(base, reordered, key)).data, one.data)
      const changed = await request(base, reserve('A', 1), key)
      assert.equal(changed.status, 409)
      assert.equal(changed.error.code, 'IDEMPOTENCY_CONFLICT')
      assert.equal(
        (await request(transition(one.data.id), move('CANCELLED', 1), key)).error.code,
        'IDEMPOTENCY_CONFLICT',
      )
      const independent = await request(
        base,
        { ...reserve('B', 20), expected: { ...expected, stockVersion: 2 } },
        key,
        'operator-two',
      )
      assert.equal(independent.status, 201)
      assert.notEqual(independent.data.id, one.data.id)
      assert.equal(independent.data.actorSub, 'operator-two')
      const saved = await rows('IDEMP#operator-one')
      assert.equal(saved.length, 1)
      assert.equal(saved[0]?.expiresAt, Math.floor(Date.parse(one.data.createdAt) / 1000) + 86400)
      assert.equal(
        (await rows()).some((item) => 'expiresAt' in item),
        false,
      )
      assert.equal((await reconcile()).stock.available, 20)
    },
  )

  await t.test(
    'reservation, transit and delivery are atomic, auditable and replayable after status changes',
    async () => {
      const { request, rows, reconcile } = await fixture()
      const createKey = randomUUID(),
        transitKey = randomUUID(),
        deliveredKey = randomUUID()
      const created = await request(base, reserve(), createKey)
      assert.equal(created.status, 201)
      const dispatch = dispatchSchema.parse(created.data)
      assert.equal(dispatch.status, 'RESERVED')
      const path = transition(dispatch.id)
      const firstAudit = (await rows()).filter((r) => r.SK.startsWith('AUDIT#'))
      const current = await reconcile()
      assert.equal(current.stock.available, 40)
      assert.equal(current.shelters[0]?.reserved, 60)
      const preview = await request('/v1/plans/preview', { scenarioId: 'demo-v1' })
      assert.equal(preview.data.unmetBefore, 90)
      assert.equal((await request(path, move('DELIVERED', 1))).status, 409)
      assert.equal((await request(path, move('IN_TRANSIT', 2))).status, 409)
      const transit = await request(path, move('IN_TRANSIT', 1), transitKey, 'operator-two')
      assert.equal(transit.status, 200)
      assert.equal(transit.data.version, 2)
      assert.equal(transit.data.status, 'IN_TRANSIT')
      assert.deepEqual(await reconcile(), current)
      assert.equal((await request(path, move('CANCELLED', 2))).status, 409)
      const delivered = await request(path, move('DELIVERED', 2), deliveredKey)
      assert.equal(delivered.status, 200)
      assert.equal(delivered.data.status, 'DELIVERED')
      assert.equal(delivered.data.version, 3)
      const after = await reconcile()
      assert.deepEqual(after.stock, current.stock)
      assert.equal(after.shelters[0]?.reserved, 0)
      assert.equal(after.shelters[0]?.delivered, 60)
      const complete = await rows()
      const replay = await request(base, reserve(), createKey)
      assert.equal(replay.status, 201)
      assert.deepEqual(replay.data, created.data)
      assert.deepEqual(
        (await request(path, move('IN_TRANSIT', 1), transitKey, 'operator-two')).data,
        transit.data,
      )
      assert.deepEqual(
        (await request(path, move('DELIVERED', 2), deliveredKey)).data,
        delivered.data,
      )
      assert.equal((await request(path, move('DELIVERED', 3))).status, 409)
      assert.equal((await request(path, move('CANCELLED', 3))).status, 409)
      assert.deepEqual(await rows(), complete)
      const audits = complete.filter((r) => r.SK.startsWith('AUDIT#'))
      assert.equal(audits.length, 3)
      assert.deepEqual(audits[0], firstAudit[0])
      const history = await request(activity)
      assert.equal(history.status, 200)
      const events = activitySchema.array().parse(history.data.items)
      assert.deepEqual(
        events.map((e) => [e.beforeStatus, e.afterStatus, e.qty]),
        [
          ['IN_TRANSIT', 'DELIVERED', 60],
          ['RESERVED', 'IN_TRANSIT', 60],
          [null, 'RESERVED', 60],
        ],
      )
      assert.deepEqual(
        events.map((e) => e.requestId),
        [delivered.requestId, transit.requestId, created.requestId],
      )
      assert.equal(events[1]?.actorSub, 'operator-two')
      assert.equal((await rows('IDEMP#operator-one')).length, 2)
      assert.equal((await rows('IDEMP#operator-two')).length, 1)
    },
  )

  await t.test(
    'cancellation restores stock once and a second dispatch uses the refreshed versions',
    async () => {
      const { request, reconcile, rows } = await fixture()
      const first = await request(base, reserve())
      const path = transition(first.data.id)
      const key = randomUUID()
      const cancel = await request(path, move('CANCELLED', 1), key)
      assert.equal(cancel.status, 200)
      assert.equal(cancel.data.status, 'CANCELLED')
      const before = await rows()
      assert.deepEqual((await request(path, move('CANCELLED', 1), key)).data, cancel.data)
      assert.equal((await request(path, move('CANCELLED', 2))).status, 409)
      assert.deepEqual(await rows(), before)
      const current = await reconcile()
      assert.equal(current.stock.available, 100)
      assert.equal(current.shelters[0]?.reserved, 0)
      assert.equal(current.shelters[0]?.version, 3)
      const plan = await request('/v1/plans/preview', { scenarioId: 'demo-v1' })
      assert.equal(plan.data.unmetBefore, 150)
      const second = await request(base, { ...reserve(), expected: plan.data.ranked[0].versions })
      assert.equal(second.status, 201)
      assert.equal((await reconcile()).stock.available, 40)
      const one = await request(base, undefined, undefined, undefined, { limit: '1' })
      const two = await request(base, undefined, undefined, undefined, {
        cursor: one.data.nextCursor,
      })
      assert.notEqual(one.data.items[0].id, two.data.items[0].id)
      assert.equal(two.data.nextCursor, null)
      // A filtered request may need to continue past an empty page.
      const status = two.data.items[0].status
      const skipped = await request(base, undefined, undefined, undefined, { limit: '1', status })
      assert.deepEqual(skipped.data.items, [])
      assert.equal(skipped.data.nextCursor, one.data.nextCursor)
      const continued = await request(base, undefined, undefined, undefined, {
        cursor: skipped.data.nextCursor,
        status,
      })
      assert.deepEqual(continued.data.items, two.data.items)
      const match = await request(base, undefined, undefined, undefined, { status: 'CANCELLED' })
      assert.deepEqual(match.data.items, [cancel.data])
      const newest = await request(activity, undefined, undefined, undefined, { limit: '1' })
      const older = await request(activity, undefined, undefined, undefined, {
        cursor: newest.data.nextCursor,
      })
      assert.equal(newest.data.items[0].dispatchId, second.data.id)
      assert.deepEqual(
        older.data.items.map((e: { action: string }) => e.action),
        ['CANCEL', 'RESERVE'],
      )
    },
  )

  await t.test(
    'weather changes after pre-read roll back every reservation side effect',
    async () => {
      const { request, store, table, rows, reconcile } = await fixture()
      const commit = store.commit
      store.commit = async (...args) => {
        await client.send(
          new UpdateCommand({
            TableName: table,
            Key: { PK: partition, SK: 'WEATHER#A' },
            UpdateExpression: 'SET #v = :new',
            ExpressionAttributeNames: { '#v': 'version' },
            ExpressionAttributeValues: { ':new': 2 },
          }),
        )
        return commit(...args)
      }
      const stale = await request(base, reserve())
      assert.equal(stale.status, 409)
      assert.equal((await rows()).length, 8)
      assert.deepEqual(await rows('IDEMP#operator-one'), [])
      assert.equal((await reconcile()).stock.available, 100)
    },
  )

  await t.test('response lost after commit is recovered by the persistent receipt', async () => {
    const { request, store, rows, reconcile } = await fixture()
    const commit = store.commit
    store.commit = async (...args) => {
      await commit(...args)
      throw new Error('response lost')
    }
    const key = randomUUID()
    const result = await request(base, reserve(), key)
    assert.equal(result.status, 201)
    assert.deepEqual((await request(base, reserve(), key)).data, result.data)
    assert.equal((await rows('IDEMP#operator-one')).length, 1)
    assert.equal((await reconcile()).stock.available, 40)
  })

  await t.test(
    'two coordinators racing to cancel and start transit commit exactly one event',
    async () => {
      const { request, store, rows, reconcile } = await fixture()
      const initial = await request(base, reserve())
      const path = transition(initial.data.id)
      store.dispatch = synchronizePreReads(store.dispatch)
      const results = await Promise.all([
        request(path, move('CANCELLED', 1)),
        request(path, move('IN_TRANSIT', 1), randomUUID(), 'operator-two'),
      ])
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
      assert.equal((await rows()).filter((row) => row.SK.startsWith('AUDIT#')).length, 2)
      assert.equal(
        (await rows('IDEMP#operator-one')).length + (await rows('IDEMP#operator-two')).length,
        2,
      )
      const winner = results.find((r) => r.status === 200)?.data
      assert.equal((await reconcile()).stock.available, winner.status === 'CANCELLED' ? 100 : 40)
    },
  )
}
