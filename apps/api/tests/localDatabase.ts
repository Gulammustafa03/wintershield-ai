import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { access } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import type { TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { CreateTableCommand, ListTablesCommand } from '@aws-sdk/client-dynamodb'
import { localClient } from '../scripts/localClient.ts'
import { documentClient } from '../src/db/client.ts'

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

export async function localDatabase(t: TestContext) {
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
  return { client, table, endpoint, createTable }
}
