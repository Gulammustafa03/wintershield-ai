import { z } from 'zod'
import { scenarioId, shelterIdSchema } from './demo.ts'

const version = z.int().positive()
const quantity = z.int().positive().max(1_000_000_000)
export const dispatchIdSchema = z.uuid().toLowerCase()
export const actorSchema = z.string().regex(/^[a-zA-Z0-9._:-]{1,128}$/)
export const statusSchema = z.enum(['RESERVED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'])

export const reservationSchema = z.strictObject({
  scenarioId: z.literal(scenarioId),
  shelterId: shelterIdSchema,
  qty: quantity,
  expected: z.strictObject({
    stockVersion: version,
    shelterVersion: version,
    weatherVersion: version,
    scenarioVersion: version,
  }),
})

export const transitionSchema = z.strictObject({
  toStatus: statusSchema,
  expectedVersion: version,
})

const limit = z
  .string()
  .regex(/^[1-9][0-9]?$/)
  .transform(Number)
  .pipe(z.int().max(50))
  .optional()
export const dispatchPageSchema = z.strictObject({
  limit,
  cursor: dispatchIdSchema.optional(),
  status: statusSchema.optional(),
})
export const activityPageSchema = z.strictObject({
  limit,
  cursor: z.templateLiteral([z.iso.datetime({ precision: 3 }), '_', z.uuid()]).optional(),
})

export const dispatchSchema = z.strictObject({
  id: dispatchIdSchema,
  shelterId: shelterIdSchema,
  qty: quantity,
  status: statusSchema,
  actorSub: actorSchema,
  version,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export const activitySchema = z.strictObject({
  id: dispatchIdSchema,
  at: z.iso.datetime({ precision: 3 }),
  actorSub: actorSchema,
  action: z.enum(['RESERVE', 'START_TRANSIT', 'DELIVER', 'CANCEL']),
  dispatchId: dispatchIdSchema,
  shelterId: shelterIdSchema,
  qty: quantity,
  requestId: z.string().min(1).max(128),
  beforeStatus: statusSchema.nullable(),
  afterStatus: statusSchema,
})

export type Reservation = z.infer<typeof reservationSchema>
export type Transition = z.infer<typeof transitionSchema>
export type Dispatch = z.infer<typeof dispatchSchema>
export type Activity = z.infer<typeof activitySchema>
export type DispatchPage = z.infer<typeof dispatchPageSchema>
export type ActivityPage = z.infer<typeof activityPageSchema>

// Internal receipt payload. Persist the original response even as the dispatch advances.
export const receiptSchema = z
  .strictObject({
    route: z.string().min(1).max(128),
    requestHash: z.string().regex(/^[a-f0-9]{64}$/),
    resultId: dispatchIdSchema,
    resultStatus: z.union([z.literal(200), z.literal(201)]),
    result: dispatchSchema,
    expiresAt: z.int().positive(),
  })
  .refine((row) => row.resultId === row.result.id)
export type Receipt = z.infer<typeof receiptSchema>
