import { demoScenarioSchema, type DemoScenario } from '@wintershield/contracts'
import { preview, totals, shelterId, weights } from '@wintershield/api/planning'

type Site = DemoScenario['shelters'][number]
type Evidence = DemoScenario['weather'][number]

export type Shelter = Site & {
  weather: Evidence
  gap: number
  score: number
  proposed: number
  priority: 'High' | 'Medium' | 'Standard'
  reason: string
}

// Only used by the explicit synthetic console. Private API reads remain server-side.
export function snapshot(input: unknown) {
  const seed = demoScenarioSchema.parse(input)
  const plan = preview(seed, Date.parse(seed.meta.updatedAt))
  const sites: Shelter[] = plan.ranked.map((row) => {
    const site = seed.shelters.find((s) => shelterId(s) === row.shelterId)
    const weather = seed.weather.find((w) => w.SK === 'WEATHER#' + row.shelterId)
    if (!site || !weather) throw new Error('Incomplete scenario')
    return {
      ...site,
      weather,
      score: row.score,
      gap: row.gap,
      proposed: row.qty,
      priority: row.score >= 60 ? 'High' : row.score >= 45 ? 'Medium' : 'Standard',
      reason:
        `The score weights the ${weather.minC}°C low at ${weights.cold * 100}%, the gap of ${row.gap} blankets at ${weights.need * 100}% and the site indicator at ${weights.vulnerability * 100}%. ` +
        (row.unmet
          ? `This proposal leaves ${row.unmet} blankets unmet.`
          : 'This proposal covers the full request.'),
    }
  })
  const lows = seed.weather.map((w) => w.minC)
  return {
    ...totals(seed),
    sites,
    proposed: plan.proposed,
    unmet: plan.unmetAfter,
    coverage: plan.potentialCoverage,
    remaining: plan.remaining,
    updatedAt: seed.meta.updatedAt,
    low: Math.min(...lows),
    high: Math.max(...lows),
  }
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
