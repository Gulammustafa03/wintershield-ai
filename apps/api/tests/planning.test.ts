import { describe, it, expect } from 'vitest'
import { demoScenarioSchema, scenarioSchema, type Scenario } from '@wintershield/contracts'
import seed from '../../../fixtures/demo-v1.json'
import { preview, priority, gap, totals, defaultPolicy } from '../src/domain/planning'
import { fixtureRepository } from '../src/db/repository'

const demo = demoScenarioSchema.parse(seed)
const now = Date.parse(demo.meta.updatedAt)
const scenario = (): Scenario => structuredClone(demo)
function live(): Scenario {
  const data = scenario()
  data.meta.mode = 'LIVE'
  data.weather = data.weather.map((w) => ({ ...w, mode: 'LIVE', source: 'Test provider' }))
  return scenarioSchema.parse(data)
}

describe('priority policy', () => {
  it('reproduces the reference ranks, partial coverage and unmet units', () => {
    const plan = preview(demo, now)
    expect(plan.ranked.map((s) => [s.shelterId, s.score, s.qty, s.unmet])).toEqual([
      ['A', 69, 60, 0],
      ['B', 53, 40, 10],
      ['C', 40, 0, 40],
    ])
    expect(plan.allocations).toEqual([
      { shelterId: 'A', qty: 60 },
      { shelterId: 'B', qty: 40 },
    ])
    expect(plan).toMatchObject({
      mode: 'SCENARIO',
      unmetBefore: 150,
      unmetAfter: 50,
      proposed: 100,
      remaining: 0,
      reservable: true,
      reviewRequired: false,
      whatIf: false,
    })
    expect(plan.potentialCoverage * 100).toBeCloseTo(66.7, 1)
    expect(plan.ranked[0]?.components).toEqual({
      coldSignal: 11 / 15,
      needSignal: 0.6,
      vulnerability: 0.8,
      weightTotal: 1,
    })
  })
  it('clamps both signals and protects a nonnegative gap', () => {
    expect(priority(130, 1, -20).score).toBe(100)
    expect(priority(100, 1, 0).score).toBe(100)
    expect(priority(0, 0, 15).score).toBe(0)
    expect(priority(0, 0, 30).score).toBe(0)
    expect(gap({ requested: 9, reserved: 5, delivered: 7 })).toBe(0)
  })
  it('sorts equal scores by gap, then by stable ID regardless of input order', () => {
    const data = scenario()
    data.shelters.reverse()
    for (const s of data.shelters) {
      s.requested = s.SK === 'SHELTER#A' ? 100 : 110
      s.vulnerability = 0.5
    }
    for (const w of data.weather) w.minC = 2
    expect(preview(data, now).ranked.map((s) => s.shelterId)).toEqual(['B', 'C', 'A'])
  })
  it('skips covered shelters and keeps delivered and reserved stock distinct', () => {
    const data = scenario()
    data.stock.available = 40
    data.shelters[0]!.reserved = 60
    expect(totals(data)).toMatchObject({ reserved: 60, delivered: 0, outstanding: 90 })
    const plan = preview(data, now)
    expect(plan.allocations).toEqual([{ shelterId: 'B', qty: 40 }])
    expect(plan.ranked.map((s) => s.shelterId)).toEqual(['B', 'C'])
    data.shelters[0]!.reserved = 0
    data.shelters[0]!.delivered = 60
    expect(preview(data, now)).toEqual(plan)
    expect(totals(data)).toMatchObject({ reserved: 0, delivered: 60, outstanding: 90 })
  })
  it('handles no open demand without a division by zero', () => {
    const data = scenario()
    data.shelters.forEach((s) => {
      s.requested = 0
    })
    expect(preview(data, now)).toMatchObject({
      ranked: [],
      allocations: [],
      remaining: 100,
      unmetAfter: 0,
      potentialCoverage: 0,
      reservable: false,
    })
  })
  it('omits zero allocations for zero stock and caps oversupply at demand', () => {
    const data = scenario()
    data.stock.initialStock = data.stock.available = 0
    expect(preview(data, now)).toMatchObject({
      proposed: 0,
      allocations: [],
      unmetAfter: 150,
      reservable: false,
    })
    expect(preview(demo, now, { available: 180 })).toMatchObject({
      proposed: 150,
      remaining: 30,
      unmetAfter: 0,
      potentialCoverage: 1,
    })
  })
  it('keeps explicit scenario times usable regardless of wall clock', () => {
    const row = preview(demo, now + 30 * 86400000).ranked[0]
    expect(row?.weather).toMatchObject({
      source: 'SYNTHETIC',
      status: 'SCENARIO',
      observedAt: seed.weather[0]?.observedAt,
    })
    expect(row?.score).toBe(69)
  })
  it('marks absent weather, excludes the cold signal and renormalizes', () => {
    const data = scenario()
    data.weather.shift()
    const plan = preview(scenarioSchema.parse(data), now)
    const row = plan.ranked.find((s) => s.shelterId === 'A')
    expect(row).toMatchObject({
      reviewRequired: true,
      weather: { status: 'MISSING', source: null, minC: null },
      components: { coldSignal: null, weightTotal: 0.55 },
      score: 65,
      versions: { weatherVersion: null },
    })
    expect(plan.reservable).toBe(false)
  })
  it('uses fetchedAt for the inclusive freshness boundary and rejects future fetches', () => {
    const data = live()
    const threshold = defaultPolicy.maxAgeMs
    expect(preview(data, now + threshold).ranked[0]?.weather.status).toBe('LIVE')
    for (const instant of [now + threshold + 1, now - 1]) {
      expect(preview(data, instant).ranked[0]).toMatchObject({
        weather: {
          status: 'STALE',
          minC: null,
          source: 'Test provider',
          forecastFor: seed.weather[0]?.forecastFor,
        },
        reviewRequired: true,
        score: 65,
      })
    }
    expect(
      preview(data, now + 10, undefined, { ...defaultPolicy, maxAgeMs: 5 }).reviewRequired,
    ).toBe(true)
  })
  it('reorders an isolated temperature and stock simulation, retaining original versions', () => {
    const before = structuredClone(demo)
    const plan = preview(demo, now, { available: 25, minCByShelter: { A: 20, C: -5 } })
    expect(plan.allocations).toEqual([{ shelterId: 'C', qty: 25 }])
    expect(plan.ranked[0]?.weather).toMatchObject({ status: 'WHAT_IF', minC: -5, observedAt: null })
    expect(plan).toMatchObject({
      whatIf: true,
      reservable: false,
      unmetBefore: 150,
      unmetAfter: 125,
    })
    expect(plan.ranked[0]?.versions).toEqual({
      scenarioVersion: 1,
      stockVersion: 1,
      shelterVersion: 1,
      weatherVersion: 1,
    })
    expect(demo).toEqual(before)
  })
  it('does not share mutable fixture snapshots', async () => {
    const store = fixtureRepository(demo)
    const first = await store.read()
    if (!first) throw new Error('Fixture not found')
    first.stock.available = 0
    expect(await store.read()).toEqual(demo)
  })
})
