import {
  demoScenarioSchema,
  type Dashboard,
  type Plan,
  type Reservation,
} from '@wintershield/contracts'
import { preview, totals, shelterId, weights } from '@wintershield/api/planning'

type Row = Plan['ranked'][number]
export type Shelter = Pick<
  Dashboard['shelters'][number],
  | 'displayName'
  | 'localityLabel'
  | 'requested'
  | 'reserved'
  | 'delivered'
  | 'vulnerability'
  | 'weather'
  | 'gap'
  | 'score'
  | 'shelterId'
> & {
  proposed: number
  priority: 'High' | 'Medium' | 'Standard'
  reason: string
  reservation?: Reservation
}

function presentation(site: Dashboard['shelters'][number], row: Row, canReserve: boolean): Shelter {
  const { weather, versions, qty, gap, score } = row
  const { shelterId, displayName, localityLabel, requested, reserved, delivered, vulnerability } =
    site
  const unavailable = weather.minC === null
  const reason = unavailable
    ? 'Temperature evidence is missing or stale. The score uses only open demand and the site indicator. Review the weather before reserving.'
    : `The score weights the ${weather.minC}°C low at ${weights.cold * 100}%, the gap of ${gap} blankets at ${weights.need * 100}% and the site indicator at ${weights.vulnerability * 100}%. ` +
      (row.unmet
        ? `This proposal leaves ${row.unmet} blankets unmet.`
        : 'This proposal covers the full request.')
  const reservation: Reservation | undefined =
    canReserve && qty > 0 && !unavailable && versions.weatherVersion !== null
      ? {
          scenarioId: 'demo-v1',
          shelterId,
          qty,
          expected: { ...versions, weatherVersion: versions.weatherVersion },
        }
      : undefined
  return {
    shelterId,
    displayName,
    localityLabel,
    requested,
    reserved,
    delivered,
    vulnerability,
    weather,
    score,
    gap,
    proposed: qty,
    priority: score >= 60 ? 'High' : score >= 45 ? 'Medium' : 'Standard',
    reason,
    ...(reservation ? { reservation } : {}),
  }
}

// Fetching dashboard and preview is not a transaction. Reject mixed revisions before review.
export function combine(current: Dashboard, plan: Plan) {
  const sitesById = new Map(current.shelters.map((site) => [site.shelterId, site]))
  const open = current.shelters.filter((site) => site.gap > 0)
  if (
    current.mode !== plan.mode ||
    current.scenarioVersion !== plan.scenarioVersion ||
    current.stock.version !== plan.stockVersion ||
    (!plan.whatIf && current.stock.available !== plan.available) ||
    open.length !== plan.ranked.length ||
    new Set(plan.ranked.map((row) => row.shelterId)).size !== open.length ||
    current.totals.outstanding !== plan.unmetBefore
  )
    throw new Error('Snapshot changed')
  const sites = plan.ranked.map((row) => {
    const site = sitesById.get(row.shelterId)
    if (
      !site ||
      site.gap !== row.gap ||
      site.version !== row.versions.shelterVersion ||
      row.versions.weatherVersion !== site.versions.weatherVersion ||
      row.versions.stockVersion !== plan.stockVersion ||
      row.versions.scenarioVersion !== plan.scenarioVersion ||
      row.qty > row.gap
    )
      throw new Error('Snapshot changed')
    return presentation(site, row, plan.reservable && !plan.whatIf && !plan.reviewRequired)
  })
  const lows = sites.flatMap((site) => (site.weather.minC === null ? [] : [site.weather.minC]))
  return {
    ...current.totals,
    plan,
    sites,
    all: current.shelters,
    mode: current.mode,
    whatIf: plan.whatIf,
    reviewRequired: plan.reviewRequired,
    available: plan.available,
    proposed: plan.proposed,
    unmet: plan.unmetAfter,
    coverage: plan.potentialCoverage,
    remaining: plan.remaining,
    updatedAt: current.updatedAt,
    low: lows.length ? Math.min(...lows) : null,
    high: lows.length ? Math.max(...lows) : null,
  }
}

// Only the standalone demo computes proposals locally.
export function snapshot(input: unknown) {
  const seed = demoScenarioSchema.parse(input)
  const plan = {
    scenarioId: 'demo-v1' as const,
    ...preview(seed, Date.parse(seed.meta.updatedAt)),
    reservable: false,
  }
  const shelters = plan.ranked.map((row) => {
    const site = seed.shelters.find((s) => shelterId(s) === row.shelterId)
    if (!site) throw new Error('Incomplete scenario')
    return { ...site, ...row }
  })
  return combine(
    {
      scenarioId: 'demo-v1',
      mode: seed.meta.mode,
      scenarioVersion: seed.meta.version,
      label: seed.meta.label,
      updatedAt: seed.meta.updatedAt,
      stock: seed.stock,
      totals: totals(seed),
      shelters,
    },
    plan,
  )
}

export type Snapshot = ReturnType<typeof snapshot>

export function displayDate(instant: string, style: 'day' | 'clock' | 'stamp' = 'clock') {
  const date = new Date(instant)
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    ...(style !== 'clock' && { day: 'numeric', month: 'short' }),
    ...(style === 'day'
      ? { year: 'numeric', weekday: 'short' }
      : { hour: '2-digit', minute: '2-digit' }),
  }).format(date)
}

export const percent = (value: number) => `${(value * 100).toFixed(1)}%`
