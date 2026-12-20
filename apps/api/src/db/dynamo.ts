import { GetCommand, QueryCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import {
  partition,
  scenarioSchema,
  shelterSchema,
  siteLimit,
  type ShelterId,
} from '@wintershield/contracts'
import { pageOf, type ScenarioRepository } from './repository.ts'
import { dispatchStore } from './dispatch.ts'

export function dynamoRepository(
  client: DynamoDBDocumentClient,
  table: string,
): ScenarioRepository {
  const read = { TableName: table, ConsistentRead: true }
  const get = async (SK: string) =>
    (await client.send(new GetCommand({ ...read, Key: { PK: partition, SK } }))).Item

  // Read at most one extra item to distinguish a final page from another cursor.
  async function prefix(kind: 'SHELTER#' | 'WEATHER#', limit: number, after?: ShelterId) {
    const rows: unknown[] = []
    let start: Record<string, unknown> | undefined = after
      ? { PK: partition, SK: kind + after }
      : undefined
    for (let page = 0; page <= siteLimit; page++) {
      const result = await client.send(
        new QueryCommand({
          ...read,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :kind)',
          ExpressionAttributeValues: { ':pk': partition, ':kind': kind },
          Limit: limit + 1 - rows.length,
          ExclusiveStartKey: start,
        }),
      )
      rows.push(...(result.Items ?? []))
      if (rows.length > siteLimit) throw new Error('Scenario record limit exceeded')
      start = result.LastEvaluatedKey
      if (!start || !Object.keys(start).length || rows.length > limit) return rows
    }
    throw new Error('Scenario page limit exceeded')
  }

  return {
    dispatches: dispatchStore(client, table),
    async read() {
      const [meta, stock, shelters, weather] = await Promise.all([
        get('META'),
        get('STOCK#BLANKET'),
        prefix('SHELTER#', siteLimit),
        prefix('WEATHER#', siteLimit),
      ])
      if (!meta) return null
      return scenarioSchema.parse({ meta, stock, shelters, weather })
    },
    async shelters({ cursor, limit = siteLimit }) {
      const [rawMeta, rows] = await Promise.all([get('META'), prefix('SHELTER#', limit, cursor)])
      const { mode } = scenarioSchema.shape.meta.parse(rawMeta)
      return {
        mode,
        ...pageOf(
          rows.map((row) => shelterSchema.parse(row)),
          limit,
        ),
      }
    },
  }
}
