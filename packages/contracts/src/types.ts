import type { z } from 'zod'
import type { demoScenarioSchema } from './demo.ts'
import type { errorResponseSchema, healthResponseSchema } from './schemas.ts'

export type HealthResponse = z.infer<typeof healthResponseSchema>
export type ErrorResponse = z.infer<typeof errorResponseSchema>
export type DemoScenario = z.infer<typeof demoScenarioSchema>
