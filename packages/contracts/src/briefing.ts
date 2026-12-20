import { z } from 'zod'
import { scenarioId } from './demo.ts'
import { healthResponseSchema } from './schemas.ts'
import type { Plan } from './workspace.ts'

export const briefingRequestSchema = z.strictObject({ scenarioId: z.literal(scenarioId) })
const sentence = z
  .string()
  .min(1)
  .max(220)
  .regex(/^[^<>\r\n]+$/)
export const briefingTextSchema = z.strictObject({
  summary: sentence,
  reasons: z.array(sentence).min(1).max(3),
  warnings: z.array(sentence).min(1).max(2),
})
export const briefingSchema = briefingTextSchema.extend({
  mode: z.enum(['rules', 'bedrock']),
  generatedAt: z.iso.datetime(),
})
export const briefingResponseSchema = z.strictObject({
  data: briefingSchema,
  requestId: healthResponseSchema.shape.requestId,
})
export type Briefing = z.infer<typeof briefingSchema>
export type BriefingText = z.infer<typeof briefingTextSchema>

// This optional request precondition only detects stale screens. Never use it as plan input.
export function planRevision(plan: Pick<Plan, 'scenarioVersion' | 'stockVersion' | 'ranked'>) {
  return [
    plan.scenarioVersion,
    plan.stockVersion,
    ...plan.ranked.map((row) =>
      [
        row.shelterId,
        row.versions.shelterVersion,
        row.versions.weatherVersion ?? 0,
        row.weather.status,
      ].join('.'),
    ),
  ].join('-')
}
