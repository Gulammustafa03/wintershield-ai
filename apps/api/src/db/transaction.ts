import { partition, type Activity, type Receipt } from '@wintershield/contracts'
import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb'
import type { Change } from '../domain/dispatch.ts'

export function receiptKey(actorSub: string, key: string) {
  return { PK: 'IDEMP#' + actorSub, SK: 'KEY#' + key }
}

export function transaction(
  table: string,
  change: Change,
  event: Activity,
  key: string,
  receipt: Receipt,
): TransactWriteCommandInput {
  const items: NonNullable<TransactWriteCommandInput['TransactItems']> = []
  const target = (SK: string) => ({ TableName: table, Key: { PK: partition, SK } })
  function append(Item: Record<string, unknown>) {
    items.push({ Put: { TableName: table, Item, ConditionExpression: 'attribute_not_exists(PK)' } })
  }

  const { next, previous, site, stock, expected } = change
  const { id, ...fields } = next
  const sk = 'DISPATCH#' + id
  if (!previous) {
    if (!expected || !stock || !site) throw new Error('Incomplete reservation')
    append({ PK: partition, SK: sk, ...fields })
    for (const [SK, version] of [
      ['META', expected.scenarioVersion],
      ['WEATHER#' + next.shelterId, expected.weatherVersion],
    ] as const) {
      items.push({
        ConditionCheck: {
          ...target(SK),
          ConditionExpression: '#v = :v',
          ExpressionAttributeNames: { '#v': 'version' },
          ExpressionAttributeValues: { ':v': version },
        },
      })
    }
  } else {
    items.push({
      Update: {
        ...target(sk),
        ConditionExpression:
          '#v = :prev AND #status = :before AND qty = :qty AND shelterId = :site',
        UpdateExpression: 'SET #v = :version, #status = :after, updatedAt = :time',
        ExpressionAttributeNames: { '#v': 'version', '#status': 'status' },
        ExpressionAttributeValues: {
          ':prev': previous.version,
          ':before': previous.status,
          ':qty': next.qty,
          ':site': next.shelterId,
          ':version': next.version,
          ':after': next.status,
          ':time': next.updatedAt,
        },
      },
    })
  }
  if (stock) {
    // Check and update each item once. DynamoDB forbids a second operation on the same key.
    const reserve = previous === null
    const { before, after } = stock
    items.push({
      Update: {
        ...target(before.SK),
        ConditionExpression:
          '#v = :prev AND available = :oldAvailable AND ' +
          (reserve ? 'available >= :qty' : 'initialStock >= :available'),
        UpdateExpression: 'SET #v = :version, available = :available, updatedAt = :time',
        ExpressionAttributeNames: { '#v': 'version' },
        ExpressionAttributeValues: {
          ':prev': before.version,
          ':version': after.version,
          ':available': after.available,
          ':oldAvailable': before.available,
          ':time': after.updatedAt,
          ...(reserve ? { ':qty': next.qty } : {}),
        },
      },
    })
  }
  if (site) {
    const { before, after } = site
    items.push({
      Update: {
        ...target(before.SK),
        ConditionExpression:
          '#v = :oldVersion AND requested = :requested AND #r = :oldReserved AND delivered = :oldDelivered',
        UpdateExpression:
          'SET #v = :version, #r = :reserved, delivered = :delivered, updatedAt = :time',
        ExpressionAttributeNames: { '#v': 'version', '#r': 'reserved' },
        ExpressionAttributeValues: {
          ':oldVersion': before.version,
          ':requested': before.requested,
          ':oldReserved': before.reserved,
          ':oldDelivered': before.delivered,
          ':reserved': after.reserved,
          ':delivered': after.delivered,
          ':version': after.version,
          ':time': after.updatedAt,
        },
      },
    })
  }
  const { at, id: eventId, ...audit } = event
  append({ PK: partition, SK: 'AUDIT#' + at + '#' + eventId, ...audit })
  append({ ...receiptKey(event.actorSub, key), ...receipt })
  return { TransactItems: items }
}
