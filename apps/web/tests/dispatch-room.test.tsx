import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { demoScenarioSchema } from '@wintershield/contracts'
import seed from '../../../fixtures/demo-v1.json'
import { currentPage, pages } from '../src/app/navigation'
import { Shell } from '../src/app/Shell'
import { Operations } from '../src/features/Operations'
import { Review, Allocation } from '../src/features/allocation/Allocation'
import { ShelterQueue } from '../src/features/queue/ShelterQueue'
import { ScenarioState } from '../src/features/scenario/ScenarioState'
import { displayDate, percent, snapshot } from '../src/features/scenario/snapshot'
import { loadDemo } from '../src/features/scenario/loadDemo'

const fixture = demoScenarioSchema.parse(seed)
const data = snapshot(fixture)

describe('demo-v1 presentation', () => {
  it('reports potential coverage, never a completed delivery', () => {
    expect(data).toMatchObject({
      requested: 150,
      available: 100,
      proposed: 100,
      reserved: 0,
      delivered: 0,
      unmet: 50,
      remaining: 0,
    })
    expect(percent(data.coverage)).toBe('66.7%')
    expect(data.sites.map((s) => [s.score, s.gap, s.proposed, s.weather.minC])).toEqual([
      [69, 60, 60, 4],
      [53, 50, 40, 7],
      [40, 40, 0, 9],
    ])
    expect(fixture).toEqual(seed)
  })
  it('associates weather by shelter key independently of file order', () => {
    const reordered = {
      ...fixture,
      weather: [...fixture.weather].reverse(),
      shelters: [...fixture.shelters].reverse(),
    }
    expect(snapshot(reordered)).toEqual(data)
  })
  it('does not reinterpret an incompatible seed as a valid plan', () => {
    expect(() => snapshot({ ...fixture, stock: { ...fixture.stock, available: 99 } })).toThrow()
    expect(() => snapshot({ ...fixture, weather: [] })).toThrow()
  })
  it('labels the local forecast date across the UTC date boundary', () => {
    expect(displayDate(fixture.meta.updatedAt)).toBe('17:30')
    expect(displayDate(fixture.weather[0]!.forecastFor, 'stamp')).toContain('20 Dec')
  })
})

describe('read-only console', () => {
  it.each(Object.keys(pages))('resolves the %s deep link', (key) => {
    expect(currentPage('#/' + key)).toBe(key)
  })
  it('falls back safely for unknown hashes', () => {
    expect(currentPage('#/constructor')).toBe('overview')
  })
  it('identifies the scenario, source, shelter details and plan together', () => {
    const result = renderToStaticMarkup(
      <Shell data={data} page="overview" scenario>
        <Operations page="overview" data={data} />
      </Shell>,
    )
    for (const label of [
      'Simulated data',
      'Synthetic shelter and weather data',
      'Projected unmet',
      '66.7%',
      'Review allocation',
      'Operational activity',
      'Why this priority?',
      'Illustrative scores',
    ]) {
      expect(result).toContain(label)
    }
    for (const site of fixture.shelters) {
      expect(result).toContain(site.displayName)
      expect(result).toContain(site.localityLabel)
    }
  })
  it('offers only non-zero proposals and disables confirmation', () => {
    const html = renderToStaticMarkup(<Review data={data} onClose={() => {}} />)
    expect(html.match(/type="radio"/g)).toHaveLength(2)
    expect(html).not.toContain('West Community Center')
    expect(html).toContain('disabled=""')
    expect(html).toContain('Reservations are unavailable')
  })
  it('displays an honest empty dispatch board', () => {
    const html = renderToStaticMarkup(<Operations page="dispatches" data={data} />)
    expect(html).toContain('No dispatches yet')
    expect(html).toContain('unavailable')
  })
  it('keeps empty lists and unavailable allocations explicit', () => {
    expect(renderToStaticMarkup(<ShelterQueue sites={[]} />)).toContain('No requests')
    const empty = renderToStaticMarkup(
      <Allocation data={{ ...data, sites: [], proposed: 0, coverage: 0 }} />,
    )
    expect(empty).toContain('No allocation to review')
    expect(empty).not.toContain('Review allocation')
  })
  it.each(['loading', 'error', 'unavailable'] as const)(
    'renders the %s state without stale metrics',
    (state) => {
      const html = renderToStaticMarkup(<ScenarioState state={state} retry={() => {}} />)
      expect(html).not.toContain('66.7%')
      expect(html).toContain(
        { loading: 'Loading scenario', error: 'Try again', unavailable: 'Workspace unavailable' }[
          state
        ],
      )
    },
  )
})

describe('local scenario loading', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  it('loads the shared contract without credentials', async () => {
    const request = vi.fn().mockResolvedValue(Response.json(seed))
    vi.stubGlobal('fetch', request)
    expect(await loadDemo(new AbortController().signal)).toEqual(data)
    expect(request).toHaveBeenCalledWith(
      expect.stringContaining('demo-v1'),
      expect.objectContaining({ credentials: 'omit' }),
    )
  })
  it.each([200, 503])('rejects a malformed or unavailable snapshot (%s)', async (status) => {
    vi.stubGlobal('fetch', async () => Response.json({ source: 'LIVE' }, { status }))
    await expect(loadDemo(new AbortController().signal)).rejects.toThrow()
  })
})
