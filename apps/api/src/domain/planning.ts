import type { PreviewRequest, Scenario, ShelterId } from '@wintershield/contracts'

type Shelter = Scenario['shelters'][number]
type Weather = Scenario['weather'][number]
type WhatIf = PreviewRequest['whatIf']
export const defaultPolicy = {
  coldThresholdC: 15,
  fullNeed: 100,
  maxAgeMs: 6 * 60 * 60 * 1000,
}
export const weights = { cold: 0.45, need: 0.4, vulnerability: 0.15 } as const
type Policy = typeof defaultPolicy

export function shelterId(site: Shelter): ShelterId {
  return site.SK.slice('SHELTER#'.length) as ShelterId
}

export function gap(site: Pick<Shelter, 'requested' | 'reserved' | 'delivered'>) {
  return Math.max(0, site.requested - site.reserved - site.delivered)
}

const clamp = (n: number) => Math.min(1, Math.max(0, n))

// Illustrative operating policy only. Missing evidence never becomes a zero-degree forecast.
export function priority(
  open: number,
  vulnerability: number,
  minC: number | null,
  policy: Policy = defaultPolicy,
) {
  const needSignal = clamp(open / policy.fullNeed)
  const coldSignal =
    minC === null ? null : clamp((policy.coldThresholdC - minC) / policy.coldThresholdC)
  const weightTotal = coldSignal === null ? weights.need + weights.vulnerability : 1
  const weighted =
    weights.cold * (coldSignal ?? 0) +
    weights.need * needSignal +
    weights.vulnerability * vulnerability
  return {
    score: Math.round((100 * weighted) / weightTotal),
    components: { coldSignal, needSignal, vulnerability, weightTotal },
  }
}

export function evidence(
  record: Weather | undefined,
  override: number | undefined,
  now: number,
  policy: Policy,
) {
  if (override !== undefined)
    return {
      status: 'WHAT_IF' as const,
      source: 'WHAT_IF',
      minC: override,
      observedAt: null,
      forecastFor: null,
      fetchedAt: null,
    }
  if (!record)
    return {
      status: 'MISSING' as const,
      source: null,
      minC: null,
      observedAt: null,
      forecastFor: null,
      fetchedAt: null,
    }
  const { observedAt, forecastFor, fetchedAt, source } = record
  const age = now - Date.parse(fetchedAt)
  const usable = record.mode === 'SCENARIO' || (age >= 0 && age <= policy.maxAgeMs)
  return {
    status: usable ? record.mode : ('STALE' as const),
    source,
    minC: usable ? record.minC : null,
    observedAt,
    forecastFor,
    fetchedAt,
  }
}

export function totals(scenario: Scenario) {
  const sum = (key: 'requested' | 'reserved' | 'delivered') =>
    scenario.shelters.reduce((n, s) => n + s[key], 0)
  const requested = sum('requested')
  const reserved = sum('reserved')
  const delivered = sum('delivered')
  return {
    requested,
    reserved,
    delivered,
    available: scenario.stock.available,
    outstanding: requested - reserved - delivered,
  }
}

export function assess(
  scenario: Scenario,
  now: number,
  whatIf?: WhatIf,
  policy: Policy = defaultPolicy,
) {
  return scenario.shelters.map((site) => {
    const id = shelterId(site)
    const record = scenario.weather.find((w) => w.SK === 'WEATHER#' + id)
    const weather = evidence(record, whatIf?.minCByShelter?.[id], now, policy)
    const open = gap(site)
    return {
      shelterId: id,
      displayName: site.displayName,
      localityLabel: site.localityLabel,
      gap: open,
      weather,
      reviewRequired: weather.minC === null,
      reviewReason: weather.minC === null ? 'Weather unavailable' : null,
      ...priority(open, site.vulnerability, weather.minC, policy),
      versions: {
        scenarioVersion: scenario.meta.version,
        stockVersion: scenario.stock.version,
        shelterVersion: site.version,
        weatherVersion: record?.version ?? null,
      },
    }
  })
}

// All ranking and allocation state is local to one call. The input records never change.
export function preview(
  scenario: Scenario,
  now: number,
  whatIf?: WhatIf,
  policy: Policy = defaultPolicy,
) {
  const available = whatIf?.available ?? scenario.stock.available
  let remaining = available
  const ranked = assess(scenario, now, whatIf, policy)
    .filter((site) => site.gap > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.gap - a.gap ||
        (a.shelterId < b.shelterId ? -1 : a.shelterId > b.shelterId ? 1 : 0),
    )
    .map((site) => {
      const qty = Math.min(remaining, site.gap)
      remaining -= qty
      return { ...site, qty, unmet: site.gap - qty }
    })
  const allocations = ranked
    .filter((row) => row.qty > 0)
    .map(({ shelterId, qty }) => ({ shelterId, qty }))
  const unmetBefore = ranked.reduce((n, s) => n + s.gap, 0)
  const proposed = available - remaining
  const reviewRequired = ranked.some((s) => s.reviewRequired)
  return {
    mode: scenario.meta.mode,
    whatIf: whatIf !== undefined,
    reservable: whatIf === undefined && !reviewRequired && proposed > 0,
    reviewRequired,
    available,
    remaining,
    proposed,
    unmetBefore,
    unmetAfter: unmetBefore - proposed,
    potentialCoverage: unmetBefore ? proposed / unmetBefore : 0,
    scenarioVersion: scenario.meta.version,
    stockVersion: scenario.stock.version,
    ranked,
    allocations,
  }
}
