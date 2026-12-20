import { expect, it, vi } from 'vitest'
import { GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb'
import { partition } from '@wintershield/contracts'
import seed from '../../../fixtures/demo-v1.json'
import { documentClient } from '../src/db/client'
import { dynamoRepository } from '../src/db/dynamo'
import { localClient } from '../scripts/localClient'

it('follows LastEvaluatedKey across bounded consistent prefix queries', async () => {
  const client = documentClient(localClient('http://127.0.0.1:8000'))
  const cursor = { PK: partition, SK: 'SHELTER#A' }
  const send = vi.spyOn(client, 'send').mockImplementation(async (command) => {
    if (command instanceof GetCommand)
      return { Item: command.input.Key?.SK === 'META' ? seed.meta : seed.stock }
    if (!(command instanceof QueryCommand)) throw new Error('Unexpected write or scan')
    const params = command.input
    if (params.ExpressionAttributeValues?.[':kind'] === 'WEATHER#') return { Items: seed.weather }
    return params.ExclusiveStartKey
      ? { Items: seed.shelters.slice(1) }
      : { Items: seed.shelters.slice(0, 1), LastEvaluatedKey: cursor }
  })
  try {
    expect(await dynamoRepository(client, 'test').read()).toEqual(seed)
    expect(send).toHaveBeenCalledTimes(5)
    const queries = []
    for (const [command] of send.mock.calls) {
      expect(command.input).toMatchObject({ ConsistentRead: true, TableName: 'test' })
      if (command instanceof QueryCommand) queries.push(command.input)
    }
    expect(queries).toHaveLength(3)
    for (const query of queries) {
      expect(query.Limit).toBeLessThanOrEqual(4)
      expect(query.KeyConditionExpression).toBe('PK = :pk AND begins_with(SK, :kind)')
      expect(query.ExpressionAttributeValues?.[':pk']).toBe(partition)
    }
    expect(queries.at(-1)?.ExclusiveStartKey).toEqual(cursor)
  } finally {
    send.mockRestore()
    client.destroy()
  }
})
it.each(['https://example.org', 'http://127.0.0.1:8000/path', 'http://127.0.0.1:8000@host'])(
  'rejects non-loopback or ambiguous test targets %s',
  (target) => {
    expect(() => localClient(target)).toThrow()
  },
)
