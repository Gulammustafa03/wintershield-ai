import { z } from 'zod'

export const scenarioId = 'demo-v1'
export const partition = `SCENARIO#${scenarioId}` as const
export const shelterIdSchema = z.enum(['A', 'B', 'C'])
export const siteLimit = shelterIdSchema.options.length
const count = z.int().nonnegative().max(1_000_000_000)
const temperature = z.number().min(-100).max(70)
const timestamp = z.iso.datetime()
const label = z.string().trim().min(1).max(100)
const base = { PK: z.literal(partition), version: z.int().positive() }

export const shelterSchema = z
  .strictObject({
    ...base,
    SK: z.templateLiteral(['SHELTER#', shelterIdSchema]),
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

const weather = {
  ...base,
  SK: z.templateLiteral(['WEATHER#', shelterIdSchema]),
  minC: temperature,
  observedAt: timestamp,
  forecastFor: timestamp,
  fetchedAt: timestamp,
}
const synthetic = z.strictObject({
  ...weather,
  source: z.literal('SYNTHETIC'),
  mode: z.literal('SCENARIO'),
})
const live = z.strictObject({
  ...weather,
  mode: z.literal('LIVE'),
  source: label.refine((source) => !['SYNTHETIC', 'WHAT_IF'].includes(source.toUpperCase())),
})
const meta = z.strictObject({
  ...base,
  SK: z.literal('META'),
  label,
  mode: z.enum(['SCENARIO', 'LIVE']),
  updatedAt: timestamp,
})

export const scenarioSchema = z
  .strictObject({
    meta,
    stock: z.strictObject({
      ...base,
      SK: z.literal('STOCK#BLANKET'),
      initialStock: count,
      available: count,
      updatedAt: timestamp,
    }),
    shelters: z.array(shelterSchema).length(siteLimit),
    weather: z.array(z.discriminatedUnion('mode', [synthetic, live])).max(siteLimit),
  })
  .refine(
    ({ shelters, weather, meta }) =>
      new Set(shelters.map((s) => s.SK)).size === siteLimit &&
      new Set(weather.map((w) => w.SK)).size === weather.length &&
      weather.every((w) => w.mode === meta.mode),
    'Duplicate or inconsistent scenario records',
  )
  .refine(
    ({ stock, shelters }) =>
      stock.available + shelters.reduce((total, s) => total + s.reserved + s.delivered, 0) ===
      stock.initialStock,
    'Stock and shelter counts do not reconcile',
  )

// A stored scenario may have missing weather. The unseeded demo must be complete.
export const demoScenarioSchema = scenarioSchema
  .safeExtend({
    meta: meta.extend({ mode: z.literal('SCENARIO') }),
    weather: z.array(synthetic).length(siteLimit),
  })
  .refine(({ stock }) => stock.available === stock.initialStock, 'Cannot seed prior reservations')

const overrides = z
  .partialRecord(shelterIdSchema, temperature)
  .refine((v) => Object.keys(v).length > 0)
export const previewRequestSchema = z.strictObject({
  scenarioId: z.literal(scenarioId),
  whatIf: z
    .strictObject({
      available: count.optional(),
      minCByShelter: overrides.optional(),
    })
    .refine((v) => v.available !== undefined || v.minCByShelter !== undefined)
    .optional(),
})

export const shelterPageSchema = z.strictObject({
  limit: z
    .string()
    .regex(/^[1-9][0-9]?$/)
    .transform(Number)
    .pipe(z.int().max(siteLimit))
    .optional(),
  cursor: shelterIdSchema.optional(),
})

export type Scenario = z.infer<typeof scenarioSchema>
export type ShelterId = z.infer<typeof shelterIdSchema>
export type PreviewRequest = z.infer<typeof previewRequestSchema>
export type ShelterPage = z.infer<typeof shelterPageSchema>
