import {
  GetCommand,
  QueryCommand,
  TransactGetCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb'
import {
  activitySchema,
  dispatchSchema,
  partition,
  receiptSchema,
  scenarioSchema,
  shelterSchema,
  type Activity,
  type ActivityPage,
  type Dispatch,
  type DispatchPage,
  type Receipt,
  type ShelterId,
} from '@wintershield/contracts'
import { DispatchError, type Change, type DispatchInputs } from '../domain/dispatch.ts'
import { receiptKey, transaction } from './transaction.ts'

type Page<T> = { items: T[]; nextCursor: string | null }

export interface DispatchStore {
  receipt(actor: string, key: string): Promise<Receipt | null>
  dispatch(id: string): Promise<Dispatch | null>
  inputs(id: ShelterId): Promise<DispatchInputs>
  commit(change: Change, event: Activity, key: string, receipt: Receipt): Promise<void>
  list(page: DispatchPage): Promise<Page<Dispatch>>
  activity(page: ActivityPage): Promise<Page<Activity>>
}

function parseDispatch({ PK, SK, ...fields }: Record<string, unknown>) {
  if (PK !== partition || typeof SK !== 'string' || !SK.startsWith('DISPATCH#'))
    throw new Error('Unexpected dispatch key')
  return dispatchSchema.parse({ ...fields, id: SK.slice('DISPATCH#'.length) })
}

function parseAudit({ PK, SK, ...fields }: Record<string, unknown>) {
  if (PK !== partition || typeof SK !== 'string' || !SK.startsWith('AUDIT#'))
    throw new Error('Unexpected activity key')
  const [, at, id] = SK.split('#')
  return activitySchema.parse({ ...fields, at, id })
}

// Never report throttling, invalid expressions or outages as a stale plan.
export function isWriteConflict(error: unknown) {
  if (!(error instanceof Error)) return false
  if (
    error.name === 'TransactionConflictException' ||
    error.name === 'ConditionalCheckFailedException'
  )
    return true
  if (error.name !== 'TransactionCanceledException') return false
  const reasons = 'CancellationReasons' in error ? error.CancellationReasons : undefined
  if (!Array.isArray(reasons)) return false
  const failures = reasons.filter((reason) => reason?.Code !== 'None')
  return (
    failures.length > 0 &&
    failures.every((reason) =>
      ['ConditionalCheckFailed', 'TransactionConflict'].includes(reason?.Code),
    )
  )
}

export function dispatchStore(client: DynamoDBDocumentClient, table: string): DispatchStore {
  const read = { TableName: table, ConsistentRead: true }
  const get = async (Key: { PK: string; SK: string }) =>
    (await client.send(new GetCommand({ ...read, Key }))).Item

  async function page(kind: 'AUDIT#' | 'DISPATCH#', { limit = 20, cursor, status }: DispatchPage) {
    const start = cursor ? { PK: partition, SK: kind + cursor.replace('_', '#') } : undefined
    // Limit is a budget on evaluated rows. A filtered page can be empty with a cursor.
    const result = await client.send(
      new QueryCommand({
        ...read,
        Limit: limit,
        ExclusiveStartKey: start,
        ScanIndexForward: kind !== 'AUDIT#',
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: {
          ':pk': partition,
          ':prefix': kind,
          ...(status ? { ':status': status } : {}),
        },
        ...(status
          ? {
              FilterExpression: '#status = :status',
              ExpressionAttributeNames: { '#status': 'status' },
            }
          : {}),
      }),
    )
    const last = result.LastEvaluatedKey?.SK
    const nextCursor = typeof last === 'string' ? last.slice(kind.length).replace('#', '_') : null
    return { rows: result.Items ?? [], nextCursor }
  }

  return {
    async receipt(actor, key) {
      const item = await get(receiptKey(actor, key))
      if (!item) return null
      const { PK, SK, ...payload } = item
      if (PK !== 'IDEMP#' + actor || SK !== 'KEY#' + key) throw new Error('Unexpected receipt')
      return receiptSchema.parse(payload)
    },
    async dispatch(id) {
      const item = await get({ PK: partition, SK: 'DISPATCH#' + id })
      return item ? parseDispatch(item) : null
    },
    async inputs(id) {
      const keys = ['META', 'STOCK#BLANKET', 'SHELTER#' + id, 'WEATHER#' + id]
      try {
        const result = await client.send(
          new TransactGetCommand({
            TransactItems: keys.map((SK) => ({
              Get: { TableName: table, Key: { PK: partition, SK } },
            })),
          }),
        )
        const [meta, stock, site, weather] = (result.Responses ?? []).map((row) => row.Item)
        if (!meta || !site || !stock) throw new DispatchError('NOT_FOUND')
        return {
          meta: scenarioSchema.shape.meta.parse(meta),
          stock: scenarioSchema.shape.stock.parse(stock),
          site: shelterSchema.parse(site),
          weather: weather ? scenarioSchema.shape.weather.element.parse(weather) : undefined,
        }
      } catch (error) {
        if (isWriteConflict(error)) throw new DispatchError('CONFLICT')
        throw error
      }
    },
    async commit(change, event, key, receipt) {
      try {
        await client.send(new TransactWriteCommand(transaction(table, change, event, key, receipt)))
      } catch (error) {
        if (isWriteConflict(error)) throw new DispatchError('CONFLICT')
        throw error
      }
    },
    async list(input) {
      const { rows, nextCursor } = await page('DISPATCH#', input)
      return { items: rows.map(parseDispatch), nextCursor }
    },
    async activity(input) {
      const { rows, nextCursor } = await page('AUDIT#', input)
      return { items: rows.map(parseAudit), nextCursor }
    },
  }
}
