import {
  QueryCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb'
import { demoScenarioSchema, partition } from '@wintershield/contracts'

export class ExistingScenario extends Error {
  constructor() {
    super('Scenario already exists. No records overwritten.')
  }
}

export async function seedScenario(client: DynamoDBDocumentClient, table: string, raw: unknown) {
  const seed = demoScenarioSchema.parse(raw)
  // Refuse even a partial partition. The conditional transaction also protects racing seeders.
  const existing = await client.send(
    new QueryCommand({
      TableName: table,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': partition },
      ConsistentRead: true,
      Limit: 1,
      Select: 'COUNT',
    }),
  )
  if (existing.Count) throw new ExistingScenario()
  const records = [seed.meta, seed.stock, ...seed.shelters, ...seed.weather]
  await client.send(
    new TransactWriteCommand({
      TransactItems: records.map((Item) => ({
        Put: { TableName: table, Item, ConditionExpression: 'attribute_not_exists(PK)' },
      })),
    }),
  )
  return records.length
}
