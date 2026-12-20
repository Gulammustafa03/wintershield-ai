import type { Context } from 'aws-lambda'
import { routes } from '@wintershield/contracts/routes'
import { productionClient } from './db/client.ts'
import { dynamoRepository } from './db/dynamo.ts'
import type { ScenarioRepository } from './db/repository.ts'
import { defaultPolicy } from './domain/planning.ts'
import { failure, handleScenario, scenarioRoute, type Request } from './routes/scenario.ts'

export function createHandler(
  repository?: () => ScenarioRepository,
  now = Date.now,
  maxAgeMs = defaultPolicy.maxAgeMs,
) {
  return async function handle(event: Request, context: Pick<Context, 'awsRequestId'>) {
    const start = performance.now()
    const requestId = context.awsRequestId
    const health =
      event.requestContext.http.method === routes.health.method &&
      event.rawPath === routes.health.path
    const route = repository && scenarioRoute(event)
    const result = health
      ? { status: 200, body: { data: { status: 'ok', service: 'wintershield' } } }
      : route && repository
        ? await handleScenario(route, event, repository, now, maxAgeMs)
        : failure(404, 'NOT_FOUND', 'Route not found.')

    console.info(
      JSON.stringify({
        requestId,
        route: health ? 'GET /health' : route ? route.method + ' ' + route.path : 'unmatched',
        status: result.status,
        duration: Math.round(performance.now() - start),
      }),
    )
    return {
      statusCode: result.status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
      body: JSON.stringify({ ...result.body, requestId }),
    }
  }
}

// Construct the AWS client only on an authorized read. Vite does not mount private routes.
const table = process.env.TABLE_NAME
const age = Number(process.env.WEATHER_MAX_AGE_SECONDS)
let store: ScenarioRepository | undefined
export const handler = createHandler(
  table ? () => (store ??= dynamoRepository(productionClient(), table)) : undefined,
  Date.now,
  Number.isSafeInteger(age) && age > 0 && age <= 86400 ? age * 1000 : defaultPolicy.maxAgeMs,
)
