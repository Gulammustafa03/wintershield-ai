import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { localDatabase } from './localDatabase.ts'
import { PutCommand, QueryCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb'
import { partition } from '@wintershield/contracts'
import seed from '../../../fixtures/demo-v1.json' with { type: 'json' }
import { dynamoRepository } from '../src/db/dynamo.ts'
import { ExistingScenario, seedScenario } from '../src/db/seed.ts'
import { createHandler } from '../src/handler.ts'
import type { Request } from '../src/routes/scenario.ts'
import { checkDispatches } from './dispatch.integration.ts'

const run = promisify(execFile)

test('DynamoDB Local · isolated in-memory scenario', { timeout: 90000 }, async (t) => {
  const { client, table, endpoint, createTable } = await localDatabase(t)
  const store = dynamoRepository(client, table)
  const handle = createHandler(() => store)
  const all = async () =>
    (
      await client.send(
        new QueryCommand({
          TableName: table,
          KeyConditionExpression: 'PK = :pk',
          ExpressionAttributeValues: { ':pk': partition },
          ConsistentRead: true,
        }),
      )
    ).Items
  const cmd = () =>
    run(process.execPath, ['apps/api/scripts/seed.ts'], {
      env: { ...process.env, TABLE_NAME: table, DYNAMODB_LOCAL_ENDPOINT: endpoint },
      windowsHide: true,
    })
  async function invoke(rawPath: string, body?: object) {
    // This stub represents the trusted gateway boundary only inside this isolated test.
    const request: Request = {
      rawPath,
      requestContext: {
        http: { method: body ? 'POST' : 'GET' },
        authorizer: {
          jwt: {
            claims: { sub: 'local-test', token_use: 'access', 'cognito:groups': ['coordinator'] },
            scopes: ['wintershield/dispatch'],
          },
        },
      },
      ...(body && { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
    }
    const res = await handle(request, { awsRequestId: 'local-integration' })
    assert.equal(res.statusCode, 200)
    return JSON.parse(res.body).data
  }

  await t.test('seed CLI creates eight records and refuses a repeat', async () => {
    assert.equal(await store.read(), null)
    assert.match((await cmd()).stdout, /Seeded 8 synthetic/)
    assert.deepEqual(await store.read(), seed)
    const before = await all()
    assert.equal(before?.length, 8)
    await assert.rejects(cmd(), /already exists/)
    assert.deepEqual(await all(), before)
  })
  await t.test('prefix pages exclude unrelated records and use the correct cursor', async () => {
    await client.send(
      new PutCommand({ TableName: table, Item: { PK: partition, SK: 'UNRELATED' } }),
    )
    const first = await store.shelters({ limit: 1 })
    assert.equal(first.nextCursor, 'A')
    const second = await store.shelters({ limit: 2, cursor: 'A' })
    assert.equal(second.nextCursor, null)
    assert.deepEqual([...first.items, ...second.items], seed.shelters)
    assert.equal((await invoke('/v1/shelters')).items.length, 3)
    assert.equal((await invoke('/v1/dashboard')).totals.outstanding, 150)
  })
  await t.test('briefing reads the stored plan and leaves the partition unchanged', async () => {
    const before = await all()
    const result = await invoke('/v1/briefings', { scenarioId: 'demo-v1' })
    assert.equal(result.mode, 'rules')
    assert.match(
      result.summary,
      /100 of 150 blankets still needed. The remaining gap would be 50 blankets/,
    )
    assert.deepEqual(await all(), before)
  })
  await t.test('normal and what-if previews leave the entire partition unchanged', async () => {
    const before = await all()
    const plan = await invoke('/v1/plans/preview', { scenarioId: 'demo-v1' })
    assert.deepEqual(
      plan.ranked.map((s: { qty: number }) => s.qty),
      [60, 40, 0],
    )
    assert.equal(plan.unmetAfter, 50)
    const simulated = await invoke('/v1/plans/preview', {
      scenarioId: 'demo-v1',
      whatIf: { available: 3, minCByShelter: { C: -10, A: 20 } },
    })
    assert.equal(simulated.reservable, false)
    assert.deepEqual(simulated.allocations, [{ shelterId: 'C', qty: 3 }])
    assert.deepEqual(await all(), before)
  })
  await t.test('missing weather triggers review and seed refuses partial repair', async () => {
    await client.send(
      new DeleteCommand({ TableName: table, Key: { PK: partition, SK: 'WEATHER#A' } }),
    )
    const before = await all()
    const plan = await invoke('/v1/plans/preview', { scenarioId: 'demo-v1' })
    assert.equal(plan.reviewRequired, true)
    assert.equal(plan.ranked[0].weather.status, 'MISSING')
    await assert.rejects(seedScenario(client, table, seed), ExistingScenario)
    assert.deepEqual(await all(), before)
  })
  await t.test('concurrent initializers cannot both seed the same partition', async () => {
    const competing = table + '-second'
    await createTable(competing)
    const attempts = await Promise.allSettled([
      seedScenario(client, competing, seed),
      seedScenario(client, competing, seed),
    ])
    assert.equal(attempts.filter((a) => a.status === 'fulfilled').length, 1)
    assert.deepEqual(await dynamoRepository(client, competing).read(), seed)
  })
  await checkDispatches(t, client, createTable)
})
