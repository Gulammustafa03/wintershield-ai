import {
  routes,
  scenarioId,
  activityPageSchema,
  dispatchIdSchema,
  dispatchPageSchema,
  reservationSchema,
  transitionSchema,
} from '@wintershield/contracts'
import type { ScenarioRepository } from '../db/repository.ts'
import { DispatchError, type Command } from '../domain/dispatch.ts'
import { executeDispatch } from '../services/dispatch.ts'
import { failure, header, invalid, jsonBody, success, unavailable, type Request } from './http.ts'

const transitionPath = /^\/v1\/dispatches\/([^/]+)\/transition$/
const fixed = [routes.reserve, routes.dispatches, routes.activity]

export function dispatchRoute(event: Request) {
  const method = event.requestContext.http.method
  if (method === 'POST' && transitionPath.test(event.rawPath)) return routes.transition
  return fixed.find((r) => r.method === method && r.path === event.rawPath)
}

type Route = NonNullable<ReturnType<typeof dispatchRoute>>

function command(route: Route, event: Request): Command | null {
  if (!header(event, 'content-type')) return null
  const raw = jsonBody(event)
  if (route === routes.reserve) {
    const body = reservationSchema.safeParse(raw)
    return body.success ? { kind: 'reserve', body: body.data } : null
  }
  const id = dispatchIdSchema.safeParse(transitionPath.exec(event.rawPath)?.[1])
  const body = transitionSchema.safeParse(raw)
  return body.success && id.success ? { kind: 'transition', id: id.data, body: body.data } : null
}

export async function handleDispatch(
  route: Route,
  event: Request,
  repository: () => ScenarioRepository,
  actorSub: string,
  requestId: string,
  now: () => number,
  maxAgeMs: number,
) {
  const query = event.queryStringParameters ?? {}
  try {
    if (route.method === 'GET') {
      if (event.body) return invalid
      if (route === routes.activity) {
        const page = activityPageSchema.safeParse(query)
        if (!page.success) return invalid
        const store = repository().dispatches
        if (!store) return unavailable
        return success({ scenarioId, ...(await store.activity(page.data)) })
      }
      const page = dispatchPageSchema.safeParse(query)
      if (!page.success) return invalid
      const store = repository().dispatches
      if (!store) return unavailable
      return success({ scenarioId, ...(await store.list(page.data)) })
    }

    const key = dispatchIdSchema.safeParse(header(event, 'idempotency-key'))
    const cmd = command(route, event)
    if (!key.success || !cmd || Object.keys(query).length) return invalid
    const store = repository().dispatches
    if (!store) return unavailable
    const result = await executeDispatch(store, cmd, {
      actorSub,
      requestId,
      key: key.data,
      now,
      maxAgeMs,
    })
    return success(result.data, result.status)
  } catch (error) {
    if (!(error instanceof DispatchError)) return unavailable
    if (error.code === 'NOT_FOUND')
      return failure(404, 'NOT_FOUND', 'Dispatch or scenario record not found.')
    if (error.code === 'KEY_CONFLICT')
      return failure(409, 'IDEMPOTENCY_CONFLICT', 'Key already used for a different request.')
    return failure(409, 'CONFLICT', 'Refresh and review the current inventory and dispatch state.')
  }
}
