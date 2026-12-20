import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'

export function documentClient(client: DynamoDBClient) {
  return DynamoDBDocumentClient.from(client, {
    marshallOptions: { allowImpreciseNumbers: false, removeUndefinedValues: false },
  })
}

export function productionClient() {
  return documentClient(new DynamoDBClient({ maxAttempts: 2, ignoreConfiguredEndpointUrls: true }))
}
