import type { Context } from 'aws-lambda'
import { routes } from '@wintershield/contracts/routes'
import { productionClient } from './db/client.ts'
import { dynamoRepository } from './db/dynamo.ts'
import type { ScenarioRepository } from './db/repository.ts'
import { defaultPolicy } from './domain/planning.ts'
import { handleScenario, scenarioRoute } from './routes/scenario.ts'
import { dispatchRoute, handleDispatch } from './routes/dispatch.ts'
import { failure, success, coordinator, type Request } from './routes/http.ts'
import { handleBriefing } from './routes/briefing.ts'
import { bedrockWriter } from './services/bedrock.ts'
import type { BriefingWriter } from './services/briefing.ts'

export function createHandler(
  repository?: () => ScenarioRepository,
  now = Date.now,
  maxAgeMs = defaultPolicy.maxAgeMs,
  writer?: BriefingWriter,
) {
  return async function handle(event: Request, context: Pick<Context, 'awsRequestId'>) {
    const start = performance.now()
    const requestId = context.awsRequestId
    const health =
      event.requestContext.http.method === routes.health.method &&
      event.rawPath === routes.health.path
    const briefing =
      event.requestContext.http.method === routes.briefings.method &&
      event.rawPath === routes.briefings.path
    const route =
      repository && (briefing ? routes.briefings : (dispatchRoute(event) ?? scenarioRoute(event)))

    async function respond() {
      if (health) return success({ status: 'ok', service: 'wintershield' })
      if (!repository || !route) return failure(404, 'NOT_FOUND', 'Route not found.')
      const actor = coordinator(event)
      if (typeof actor !== 'string') return actor
      switch (route.path) {
        case routes.briefings.path:
          return handleBriefing(event, repository, now, maxAgeMs, writer)
        case routes.dispatches.path:
        case routes.transition.path:
        case routes.activity.path:
          return handleDispatch(route, event, repository, actor, requestId, now, maxAgeMs)
        default:
          return handleScenario(route, event, repository, now, maxAgeMs)
      }
    }
    const result = await respond()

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

// Construct the AWS client only on an authorized operation. Vite does not mount private routes.
const table = process.env.TABLE_NAME
const age = Number(process.env.WEATHER_MAX_AGE_SECONDS)
let store: ScenarioRepository | undefined
export const handler = createHandler(
  table ? () => (store ??= dynamoRepository(productionClient(), table)) : undefined,
  Date.now,
  Number.isSafeInteger(age) && age > 0 && age <= 86400 ? age * 1000 : defaultPolicy.maxAgeMs,
  bedrockWriter(process.env),
)
