import type { DemoScenario } from '@wintershield/contracts'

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

// Fixed presentation examples from §5 of the blueprint. Never rank or allocate new inputs here.
const examples: Record<string, Pick<Shelter, 'score' | 'proposed' | 'priority' | 'reason'>> = {
  'SHELTER#A': {
    score: 69,
    proposed: 60,
    priority: 'High',
    reason:
      'The lowest overnight temperature and largest request put Yamuna first. The preview covers its full request.',
  },
  'SHELTER#B': {
    score: 53,
    proposed: 40,
    priority: 'Medium',
    reason:
      'North has the second-largest gap and a warmer forecast than Yamuna. The preview leaves part of its request open.',
  },
  'SHELTER#C': {
    score: 40,
    proposed: 0,
    priority: 'Standard',
    reason:
      'West has the smallest request and the mildest forecast. The first two proposals use all available stock.',
  },
}

export function snapshot(seed: DemoScenario) {
  const sites: Shelter[] = seed.shelters
    .map((site) => {
      const weather = seed.weather.find((w) => w.SK === site.SK.replace('SHELTER#', 'WEATHER#'))
      const example = examples[site.SK]
      const gap = site.requested - site.reserved - site.delivered
      if (!weather || !example || example.proposed > gap)
        throw new Error('Incompatible scenario example')
      return { ...site, ...example, gap, weather }
    })
    .sort((a, b) => b.score - a.score)
  const sum = (key: 'reserved' | 'requested' | 'delivered' | 'proposed' | 'gap') =>
    sites.reduce((total, site) => total + site[key], 0)
  const proposed = sum('proposed')
  const requested = sum('requested')
  const available = seed.stock.available
  if (proposed > available) throw new Error('Preview exceeds stock')
  const lows = sites.map((s) => s.weather.minC)
  return {
    sites,
    proposed,
    requested,
    available,
    reserved: sum('reserved'),
    delivered: sum('delivered'),
    unmet: sum('gap') - proposed,
    coverage: requested ? proposed / requested : 0,
    remaining: available - proposed,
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
