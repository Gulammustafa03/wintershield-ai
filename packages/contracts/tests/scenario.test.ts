import { describe, expect, it } from 'vitest'
import seed from '../../../fixtures/demo-v1.json'
import { demoScenarioSchema } from '../src'

describe('demo-v1 seed', () => {
  it('matches the blueprint inputs and uses only scenario weather', () => {
    const { meta, stock, shelters, weather } = demoScenarioSchema.parse(seed)
    expect(meta.mode).toBe('SCENARIO')
    expect(stock).toMatchObject({ available: 100, initialStock: 100 })
    expect(shelters.map((site) => [site.SK, site.requested, site.vulnerability])).toEqual([
      ['SHELTER#A', 60, 0.8],
      ['SHELTER#B', 50, 0.6],
      ['SHELTER#C', 40, 0.4],
    ])
    expect(weather.map((w) => [w.SK, w.minC, w.source])).toEqual([
      ['WEATHER#A', 4, 'SYNTHETIC'],
      ['WEATHER#B', 7, 'SYNTHETIC'],
      ['WEATHER#C', 9, 'SYNTHETIC'],
    ])
  })

  it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects invalid stock %s', (available) => {
    const stock = { ...seed.stock, available, initialStock: available }
    expect(demoScenarioSchema.safeParse({ ...seed, stock }).success).toBe(false)
  })

  it.each([
    { available: 99 },
    { version: 0 },
    { updatedAt: 'yesterday' },
    { PK: 'SCENARIO#private' },
  ])('rejects inconsistent stock %o', (override) => {
    const stock = { ...seed.stock, ...override }
    expect(demoScenarioSchema.safeParse({ ...seed, stock }).success).toBe(false)
  })

  it.each([
    { SK: 'SHELTER#B' },
    { vulnerability: 1.1 },
    { reserved: 50, delivered: 11 },
    { contact: 'extra' },
  ])('rejects invalid or duplicate shelters %o', (override) => {
    const shelters = [{ ...seed.shelters[0], ...override }, ...seed.shelters.slice(1)]
    expect(demoScenarioSchema.safeParse({ ...seed, shelters }).success).toBe(false)
  })

  it.each([{ SK: 'WEATHER#C' }, { source: 'LIVE' }, { forecastFor: '2026-12-19' }])(
    'rejects misleading or malformed weather %o',
    (override) => {
      const weather = [{ ...seed.weather[0], ...override }, ...seed.weather.slice(1)]
      expect(demoScenarioSchema.safeParse({ ...seed, weather }).success).toBe(false)
    },
  )
})
