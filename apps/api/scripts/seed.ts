import { readFileSync } from 'node:fs'
import { documentClient, productionClient } from '../src/db/client.ts'
import { ExistingScenario, seedScenario } from '../src/db/seed.ts'
import { localClient } from './localClient.ts'

async function run() {
  const { TABLE_NAME: table, AWS_REGION, DYNAMODB_LOCAL_ENDPOINT: endpoint } = process.env
  if (
    !table ||
    !/^[A-Za-z0-9_.-]{3,255}$/.test(table) ||
    (!endpoint && !AWS_REGION) ||
    endpoint === ''
  ) {
    console.error('Set TABLE_NAME and either AWS_REGION or a loopback DYNAMODB_LOCAL_ENDPOINT.')
    process.exitCode = 1
    return
  }
  const client = endpoint ? documentClient(localClient(endpoint)) : productionClient()
  try {
    const raw: unknown = JSON.parse(
      readFileSync(new URL('../../../fixtures/demo-v1.json', import.meta.url), 'utf8'),
    )
    const count = await seedScenario(client, table, raw)
    console.log(
      `Seeded ${count} synthetic demo-v1 records in ${endpoint ? 'DynamoDB Local' : 'DynamoDB'}.`,
    )
  } finally {
    client.destroy()
  }
}

run().catch((error: unknown) => {
  console.error(
    error instanceof ExistingScenario
      ? error.message
      : 'Seed failed. Verify the fixture, table configuration, access and conditional transaction.',
  )
  process.exitCode = 1
})
