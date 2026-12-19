import { z } from 'zod'

const requestId = z.string().trim().min(1).max(128)

export const healthResponseSchema = z.strictObject({
  data: z.strictObject({ status: z.literal('ok'), service: z.literal('wintershield') }),
  requestId,
})

export const errorResponseSchema = z.strictObject({
  error: z.strictObject({
    code: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
    message: z.string().trim().min(1),
  }),
  requestId,
})
