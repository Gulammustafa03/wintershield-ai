import {
  demoScenarioSchema,
  type DemoScenario,
  type Scenario,
  type ShelterId,
  type ShelterPage,
} from '@wintershield/contracts'
import { shelterId } from '../domain/planning.ts'
import type { DispatchStore } from './dispatch.ts'

export interface ScenarioRepository {
  dispatches?: DispatchStore
  read(): Promise<Scenario | null>
  shelters(page: ShelterPage): Promise<{
    mode: Scenario['meta']['mode']
    items: Scenario['shelters']
    nextCursor: ShelterId | null
  }>
}

export function pageOf(sites: Scenario['shelters'], limit: number) {
  const items = sites.slice(0, limit)
  const last = items.at(-1)
  return { items, nextCursor: last && sites.length > limit ? shelterId(last) : null }
}

export function fixtureRepository(input: DemoScenario): ScenarioRepository {
  const seed = demoScenarioSchema.parse(input)
  return {
    async read() {
      return structuredClone(seed)
    },
    async shelters({ cursor, limit = seed.shelters.length }) {
      const sites = structuredClone(seed.shelters)
        .filter((s) => !cursor || shelterId(s) > cursor)
        .sort((a, b) => a.SK.localeCompare(b.SK))
      return { mode: seed.meta.mode, ...pageOf(sites, limit) }
    },
  }
}
