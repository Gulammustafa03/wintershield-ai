import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { access } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { CreateTableCommand, ListTablesCommand } from '@aws-sdk/client-dynamodb'
import { PutCommand, QueryCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb'
import { partition } from '@wintershield/contracts'
import seed from '../../../fixtures/demo-v1.json' with { type: 'json' }
import { localClient } from '../scripts/localClient.ts'
import { documentClient } from '../src/db/client.ts'
import { dynamoRepository } from '../src/db/dynamo.ts'
import { ExistingScenario, seedScenario } from '../src/db/seed.ts'
import { createHandler } from '../src/handler.ts'
import type { Request } from '../src/routes/scenario.ts'
import { checkDispatches } from './dispatch.integration.ts'

const run = promisify(execFile)

async function freePort() {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  server.close()
  await once(server, 'close')
  if (!address || typeof address === 'string') throw new Error('No local port')
  return address.port
}

test('DynamoDB Local · isolated in-memory scenario', { timeout: 90000 }, async (t) => {
  const home = resolve(process.env.DYNAMODB_LOCAL_HOME ?? '.local/dynamodb-local')
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java'
  await access(join(home, 'DynamoDBLocal.jar'))
  const port = await freePort()
  const endpoint = 'http://127.0.0.1:' + port
  const table = 'wintershield-' + randomUUID()
  const db = spawn(
    java,
    [
      '-Djava.library.path=./DynamoDBLocal_lib',
      '-jar',
      'DynamoDBLocal.jar',
      '-inMemory',
      '-sharedDb',
      '-disableTelemetry',
      '-port',
      String(port),
      '-cors',
      endpoint,
    ],
    { cwd: home, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] },
  )
  t.after(() => {
    if (db.exitCode === null) db.kill()
  })
  await once(db, 'spawn')
  const raw = localClient(endpoint)
  const client = documentClient(raw)
  t.after(() => client.destroy())
  for (let attempt = 0; attempt < 80; attempt++) {
    if (db.exitCode !== null) throw new Error('DynamoDB Local stopped during startup')
    try {
      await raw.send(new ListTablesCommand({ Limit: 1 }))
      break
    } catch (error) {
      if (attempt === 79) throw error
      await delay(250)
    }
  }

  async function createTable(TableName: string) {
    await raw.send(
      new CreateTableCommand({
        TableName,
        BillingMode: 'PAY_PER_REQUEST',
        AttributeDefinitions: [
          { AttributeName: 'PK', AttributeType: 'S' },
          { AttributeName: 'SK', AttributeType: 'S' },
        ],
        KeySchema: [
          { AttributeName: 'PK', KeyType: 'HASH' },
          { AttributeName: 'SK', KeyType: 'RANGE' },
        ],
      }),
    )
  }
  await createTable(table)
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
            scopes: [],
          },
        },
      },
      ...(body && { body: JSON.stringify(body) }),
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
