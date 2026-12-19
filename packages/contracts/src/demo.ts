import { z } from 'zod'

const count = z.int().nonnegative()
const timestamp = z.iso.datetime()
const label = z.string().trim().min(1).max(100)
const base = {
  PK: z.literal('SCENARIO#demo-v1'),
  version: z.int().positive(),
}

const shelterSchema = z
  .strictObject({
    ...base,
    SK: z.string().regex(/^SHELTER#[ABC]$/),
    displayName: label,
    localityLabel: label,
    capacity: count,
    vulnerability: z.number().min(0).max(1),
    requested: count,
    reserved: count,
    delivered: count,
    updatedAt: timestamp,
  })
  .refine(
    (site) => site.reserved + site.delivered <= site.requested,
    'Reserved and delivered blankets exceed the request',
  )

const weatherSchema = z.strictObject({
  ...base,
  SK: z.string().regex(/^WEATHER#[ABC]$/),
  minC: z.number().min(-100).max(70),
  source: z.literal('SYNTHETIC'),
  mode: z.literal('SCENARIO'),
  observedAt: timestamp,
  forecastFor: timestamp,
  fetchedAt: timestamp,
})

// This schema describes only the unseeded, fictional demo-v1 dataset.
export const demoScenarioSchema = z
  .strictObject({
    meta: z.strictObject({
      ...base,
      SK: z.literal('META'),
      label,
      mode: z.literal('SCENARIO'),
      updatedAt: timestamp,
    }),
    stock: z.strictObject({
      ...base,
      SK: z.literal('STOCK#BLANKET'),
      initialStock: count,
      available: count,
      updatedAt: timestamp,
    }),
    shelters: z.array(shelterSchema).length(3),
    weather: z.array(weatherSchema).length(3),
  })
  .refine(
    ({ shelters, weather }) =>
      new Set(shelters.map((s) => s.SK)).size === 3 && new Set(weather.map((w) => w.SK)).size === 3,
    'Expected one shelter and one weather record for each of A, B and C',
  )
  .refine(
    ({ stock, shelters }) =>
      stock.available + shelters.reduce((n, s) => n + s.reserved + s.delivered, 0) ===
      stock.initialStock,
    'Stock and shelter counts do not reconcile',
  )
