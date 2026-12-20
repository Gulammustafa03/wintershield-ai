import {
  previewRequestSchema,
  routes,
  scenarioId,
  shelterPageSchema,
  type Scenario,
} from '@wintershield/contracts'
import { assess, defaultPolicy, preview, shelterId, totals } from '../domain/planning.ts'
import type { ScenarioRepository } from '../db/repository.ts'
import { failure, invalid, jsonBody, success, unavailable, type Request } from './http.ts'
export type { Request } from './http.ts'

const privateRoutes = [routes.dashboard, routes.shelters, routes.preview]
export function scenarioRoute(event: Request) {
  return privateRoutes.find(
    (r) => r.path === event.rawPath && r.method === event.requestContext.http.method,
  )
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

export async function handleScenario(
  route: (typeof privateRoutes)[number],
  event: Request,
  repository: () => ScenarioRepository,
  now: () => number,
  maxAgeMs: number,
) {
  const query = event.queryStringParameters ?? {}
  try {
    if (route === routes.shelters) {
      const page = shelterPageSchema.safeParse(query)
      if (!page.success || event.body) return invalid
      const { mode, items, nextCursor } = await repository().shelters(page.data)
      return success({ scenarioId, mode, items: items.map(summary), nextCursor })
    }

    if (Object.keys(query).length || (route === routes.dashboard && event.body)) return invalid
    const input = route === routes.preview ? previewRequestSchema.safeParse(jsonBody(event)) : null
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
