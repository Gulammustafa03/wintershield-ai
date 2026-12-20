import { z } from 'zod'
import { scenarioId, shelterIdSchema, siteLimit } from './demo.ts'
import {
  activitySchema,
  dispatchSchema,
  dispatchIdSchema,
  reservationSchema,
  transitionSchema,
  activityPageSchema,
} from './dispatch.ts'
import { healthResponseSchema } from './schemas.ts'

const count = z.int().nonnegative()
const fraction = z.number().min(0).max(1)
const version = z.int().positive()
const time = z.iso.datetime()
const mode = z.enum(['SCENARIO', 'LIVE'])
const scenario = z.literal(scenarioId)
const weather = z.strictObject({
  status: z.enum(['SCENARIO', 'LIVE', 'STALE', 'MISSING', 'WHAT_IF']),
  source: z.string().nullable(),
  minC: z.number().min(-100).max(70).nullable(),
  observedAt: time.nullable(),
  forecastFor: time.nullable(),
  fetchedAt: time.nullable(),
})
const assessment = z.strictObject({
  shelterId: shelterIdSchema,
  displayName: z.string().min(1),
  localityLabel: z.string().min(1),
  gap: count,
  weather,
  score: count.max(100),
  reviewRequired: z.boolean(),
  reviewReason: z.string().nullable(),
  components: z.strictObject({
    coldSignal: fraction.nullable(),
    needSignal: fraction,
    vulnerability: fraction,
    weightTotal: z.number().positive(),
  }),
  versions: reservationSchema.shape.expected.extend({ weatherVersion: version.nullable() }),
})
const shelter = assessment.extend({
  requested: count,
  reserved: count,
  delivered: count,
  version,
  capacity: count,
  vulnerability: fraction,
  updatedAt: time,
})
const dashboard = z.strictObject({
  scenarioId: scenario,
  label: z.string(),
  mode,
  scenarioVersion: version,
  updatedAt: time,
  stock: z.strictObject({ available: count, initialStock: count, version, updatedAt: time }),
  totals: z.strictObject({
    requested: count,
    reserved: count,
    delivered: count,
    available: count,
    outstanding: count,
  }),
  shelters: z.array(shelter).length(siteLimit),
})
const plan = z.strictObject({
  scenarioId: scenario,
  mode,
  whatIf: z.boolean(),
  reservable: z.boolean(),
  reviewRequired: z.boolean(),
  available: count,
  remaining: count,
  proposed: count,
  unmetBefore: count,
  unmetAfter: count,
  potentialCoverage: fraction,
  scenarioVersion: version,
  stockVersion: version,
  ranked: z.array(assessment.extend({ qty: count, unmet: count })).max(siteLimit),
  allocations: z
    .array(z.strictObject({ shelterId: shelterIdSchema, qty: count.positive() }))
    .max(siteLimit),
})
const response = <T extends z.ZodType>(data: T) =>
  z.strictObject({ data, requestId: healthResponseSchema.shape.requestId })
export const dashboardResponse = response(dashboard)
export const planResponse = response(plan)
export const dispatchResponse = response(dispatchSchema)
export const dispatchListResponse = response(
  z.strictObject({
    scenarioId: scenario,
    items: z.array(dispatchSchema).max(50),
    nextCursor: dispatchIdSchema.nullable(),
  }),
)
export const activityResponse = response(
  z.strictObject({
    scenarioId: scenario,
    items: z.array(activitySchema).max(50),
    nextCursor: activityPageSchema.shape.cursor.unwrap().nullable(),
  }),
)

export const actionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('reserve'), body: reservationSchema }),
  z.strictObject({ kind: z.literal('transition'), id: dispatchIdSchema, body: transitionSchema }),
])
export const pendingSchema = z.strictObject({ key: dispatchIdSchema, action: actionSchema })
export type Pending = z.infer<typeof pendingSchema>
export type Action = Pending['action']
export type Dashboard = z.infer<typeof dashboard>
export type Plan = z.infer<typeof plan>
export type DispatchList = z.infer<typeof dispatchListResponse>['data']
export type ActivityList = z.infer<typeof activityResponse>['data']
