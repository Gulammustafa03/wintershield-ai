import type { APIGatewayProxyEventV2, Context } from 'aws-lambda'
import type { ErrorResponse, HealthResponse } from '@wintershield/contracts'
import { routes } from '@wintershield/contracts/routes'

type Request = {
  rawPath: string
  requestContext: {
    http: Pick<APIGatewayProxyEventV2['requestContext']['http'], 'method'>
  }
}

export async function handler(event: Request, context: Pick<Context, 'awsRequestId'>) {
  const start = performance.now()
  const requestId = context.awsRequestId
  const isHealth =
    event.requestContext.http.method === routes.health.method &&
    event.rawPath === routes.health.path
  const statusCode = isHealth ? 200 : 404
  const response: HealthResponse | ErrorResponse = isHealth
    ? { data: { status: 'ok', service: 'wintershield' }, requestId }
    : { error: { code: 'NOT_FOUND', message: 'Route not found.' }, requestId }

  // Never record the raw URL, headers, query, body or caller-supplied identifiers.
  console.info(
    JSON.stringify({
      requestId,
      route: isHealth ? 'GET /health' : 'unmatched',
      status: statusCode,
      duration: Math.round(performance.now() - start),
    }),
  )
  return {
    statusCode,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
    body: JSON.stringify(response),
  }
}
