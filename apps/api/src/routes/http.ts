import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { actorSchema } from '@wintershield/contracts'
import { coordinatorScope } from '@wintershield/contracts/routes'

type JwtContext = APIGatewayProxyEventV2WithJWTAuthorizer['requestContext']['authorizer']
export type Request = {
  rawPath: string
  requestContext: { http: { method: string }; authorizer?: JwtContext }
  queryStringParameters?: Record<string, string | undefined>
  body?: string
  isBase64Encoded?: boolean
  headers?: Record<string, string | undefined>
}

export const failure = (status: number, code: string, message: string) => ({
  status,
  body: { error: { code, message } },
})
export const invalid = failure(400, 'VALIDATION_ERROR', 'Invalid request.')
export const unavailable = failure(
  503,
  'SERVICE_UNAVAILABLE',
  'Scenario data is temporarily unavailable.',
)
export const success = (data: unknown, status = 200) => ({ status, body: { data } })

// Only trust claims from a configured gateway authorizer. Never parse a bearer header here.
export function coordinator(event: Request) {
  const claims = event.requestContext.authorizer?.jwt?.claims
  const subject = actorSchema.safeParse(claims?.sub)
  if (!subject.success || claims?.token_use !== 'access')
    return failure(401, 'UNAUTHORIZED', 'A verified access token is required.')
  const claim = claims['cognito:groups']
  const groups = Array.isArray(claim)
    ? claim
    : typeof claim === 'string'
      ? claim.replace(/^\[|\]$/g, '').split(/[,\s]+/)
      : []
  const scopes = event.requestContext.authorizer?.jwt?.scopes
  if (
    !groups.includes('coordinator') ||
    !Array.isArray(scopes) ||
    !scopes.includes(coordinatorScope)
  )
    return failure(403, 'FORBIDDEN', 'Coordinator access required.')
  return subject.data
}

export function header(event: Request, name: string) {
  const matches = Object.entries(event.headers ?? {}).filter(([k]) => k.toLowerCase() === name)
  return matches.length === 1 ? matches[0]?.[1] : undefined
}

export function jsonBody(event: Request): unknown {
  if (event.isBase64Encoded || !event.body || Buffer.byteLength(event.body) > 4096) return null
  const type = header(event, 'content-type')
  if (type && type.split(';')[0]?.trim().toLowerCase() !== 'application/json') return null
  try {
    return JSON.parse(event.body)
  } catch {
    return null
  }
}
