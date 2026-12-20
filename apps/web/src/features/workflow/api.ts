import {
  activityResponse,
  briefingResponseSchema,
  dashboardResponse,
  dispatchListResponse,
  dispatchResponse,
  pendingSchema,
  planResponse,
  routes,
  scenarioId,
  type Pending,
  type PreviewRequest,
} from '@wintershield/contracts'
import type { Session } from '../../auth/session'
import { combine } from '../scenario/snapshot'

export class ApiFailure extends Error {
  readonly status: number
  constructor(status: number) {
    super('Coordinator request failed')
    this.status = status
  }
}

export function coordinatorApi(base: string, session: Session) {
  async function request(
    path: string,
    signal: AbortSignal,
    body?: object,
    options?: { key?: string; revision?: string },
  ) {
    if (Date.now() >= session.expires) throw new ApiFailure(401)
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      headers: {
        Authorization: 'Bearer ' + session.access,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(options?.key ? { 'Idempotency-Key': options.key } : {}),
        ...(options?.revision ? { 'X-Plan-Revision': options.revision } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    if (!res.ok) throw new ApiFailure(res.status)
    return res.json() as Promise<unknown>
  }
  const page = (path: string, cursor?: string) =>
    path + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '')
  return {
    async briefing(signal: AbortSignal, revision: string) {
      return briefingResponseSchema.parse(
        await request(routes.briefings.path, signal, { scenarioId }, { revision }),
      ).data
    },
    async snapshot(signal: AbortSignal, whatIf?: PreviewRequest['whatIf']) {
      const [dashboard, plan] = await Promise.all([
        request(routes.dashboard.path, signal),
        request(routes.preview.path, signal, { scenarioId, whatIf }),
      ])
      const preview = planResponse.parse(plan).data
      if (preview.whatIf !== !!whatIf) throw new Error('Unexpected plan')
      return combine(dashboardResponse.parse(dashboard).data, preview)
    },
    async dispatches(signal: AbortSignal, cursor?: string) {
      return dispatchListResponse.parse(await request(page(routes.dispatches.path, cursor), signal))
        .data
    },
    async activity(signal: AbortSignal, cursor?: string) {
      return activityResponse.parse(await request(page(routes.activity.path, cursor), signal)).data
    },
    async send(pending: Pending, signal: AbortSignal) {
      const { action, key } = pendingSchema.parse(pending)
      const path =
        action.kind === 'reserve'
          ? routes.reserve.path
          : routes.transition.path.replace('{id}', action.id)
      return dispatchResponse.parse(await request(path, signal, action.body, { key })).data
    },
  }
}

export function retryStore(storage: Storage, base: string, subject: string) {
  const slot = 'wintershield.pending.' + base + '.' + subject
  return {
    read(): Pending | null {
      const item = storage.getItem(slot)
      return item ? pendingSchema.parse(JSON.parse(item)) : null
    },
    write(pending: Pending) {
      storage.setItem(slot, JSON.stringify(pendingSchema.parse(pending)))
    },
    clear() {
      storage.removeItem(slot)
    },
  }
}
