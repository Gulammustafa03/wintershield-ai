import { randomBytes } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'

// Never send profile credentials to a custom endpoint, including an emulator.
export function localClient(endpoint: string) {
  if (!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(endpoint) || !new URL(endpoint).port)
    throw new Error('DynamoDB Local requires an explicit loopback port')
  return new DynamoDBClient({
    endpoint,
    region: 'us-east-1',
    maxAttempts: 1,
    credentials: {
      accessKeyId: randomBytes(8).toString('hex'),
      secretAccessKey: randomBytes(16).toString('hex'),
    },
  })
}
