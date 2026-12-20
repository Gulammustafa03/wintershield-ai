import {
  previewRequestSchema,
  routes,
  scenarioId,
  shelterPageSchema,
  type Scenario,
} from '@wintershield/contracts'
import { assess, defaultPolicy, preview, shelterId, totals } from '../domain/planning.ts'
import type { ScenarioRepository } from '../db/repository.ts'
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'

type JwtContext = APIGatewayProxyEventV2WithJWTAuthorizer['requestContext']['authorizer']
export type Request = {
  rawPath: string
  requestContext: { http: { method: string }; authorizer?: JwtContext }
  queryStringParameters?: Record<string, string | undefined>
  body?: string
  isBase64Encoded?: boolean
  headers?: Record<string, string | undefined>
}

const privateRoutes = [routes.dashboard, routes.shelters, routes.preview]
export function scenarioRoute(event: Request) {
  return privateRoutes.find(
    (r) => r.path === event.rawPath && r.method === event.requestContext.http.method,
  )
}

export const failure = (status: number, code: string, message: string) => ({
  status,
  body: { error: { code, message } },
})
const invalid = failure(400, 'VALIDATION_ERROR', 'Invalid scenario request.')
const unavailable = failure(503, 'SERVICE_UNAVAILABLE', 'Scenario data is temporarily unavailable.')
function success(data: unknown) {
  return { status: 200, body: { data } }
}

// Only API Gateway's verified authorizer context is trusted. Never parse a bearer header here.
function denied(event: Request) {
  const claims = event.requestContext.authorizer?.jwt?.claims
  if (!claims || typeof claims.sub !== 'string' || !claims.sub || claims.token_use !== 'access')
    return failure(401, 'UNAUTHORIZED', 'A verified access token is required.')
  const claim = claims['cognito:groups']
  const groups = Array.isArray(claim)
    ? claim
    : typeof claim === 'string'
      ? claim.replace(/^\[|\]$/g, '').split(/[,\s]+/)
      : []
  if (!groups.includes('coordinator'))
    return failure(403, 'FORBIDDEN', 'Coordinator access required.')
  return null
}

function summary(site: Scenario['shelters'][number]) {
  const {
    displayName,
    localityLabel,
    capacity,
    vulnerability,
    requested,
    reserved,
    delivered,
    version,
    updatedAt,
  } = site
  return {
    shelterId: shelterId(site),
    displayName,
    localityLabel,
    capacity,
    vulnerability,
    requested,
    reserved,
    delivered,
    version,
    updatedAt,
  }
}

function parseBody(event: Request) {
  if (event.isBase64Encoded || !event.body || Buffer.byteLength(event.body) > 4096) return null
  const contentType = event.headers?.['content-type'] ?? event.headers?.['Content-Type']
  if (contentType && contentType.split(';')[0]?.trim().toLowerCase() !== 'application/json')
    return null
  try {
    return previewRequestSchema.safeParse(JSON.parse(event.body))
  } catch {
    return null
  }
}

export async function handleScenario(
  route: (typeof privateRoutes)[number],
  event: Request,
  repository: () => ScenarioRepository,
  now: () => number,
  maxAgeMs: number,
) {
  const rejection = denied(event)
  if (rejection) return rejection
  const query = event.queryStringParameters ?? {}
  try {
    if (route === routes.shelters) {
      const page = shelterPageSchema.safeParse(query)
      if (!page.success || event.body) return invalid
      const { mode, items, nextCursor } = await repository().shelters(page.data)
      return success({ scenarioId, mode, items: items.map(summary), nextCursor })
    }

    if (Object.keys(query).length || (route === routes.dashboard && event.body)) return invalid
    const input = route === routes.preview ? parseBody(event) : null
    if (route === routes.preview && !input?.success) return invalid
    const current = await repository().read()
    if (!current) return failure(404, 'NOT_FOUND', 'Scenario not found.')
    const policy = { ...defaultPolicy, maxAgeMs }
    if (input?.success)
      return success({ scenarioId, ...preview(current, now(), input.data.whatIf, policy) })

    const { available, initialStock, version, updatedAt } = current.stock
    return success({
      scenarioId,
      label: current.meta.label,
      mode: current.meta.mode,
      scenarioVersion: current.meta.version,
      updatedAt: current.meta.updatedAt,
      stock: { available, initialStock, version, updatedAt },
      totals: totals(current),
      shelters: assess(current, now(), undefined, policy).map((row, index) => ({
        ...summary(current.shelters[index]!),
        ...row,
      })),
    })
  } catch {
    // Invalid persisted records, throttling and provider failures must never leak internals.
    return unavailable
  }
}
