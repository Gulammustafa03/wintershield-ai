import { briefingRequestSchema, planRevision, scenarioSchema } from '@wintershield/contracts'
import type { ScenarioRepository } from '../db/repository.ts'
import { briefingSource } from '../domain/briefing.ts'
import { defaultPolicy, preview } from '../domain/planning.ts'
import { explain, type BriefingWriter } from '../services/briefing.ts'
import { failure, header, invalid, jsonBody, success, unavailable, type Request } from './http.ts'

export async function handleBriefing(
  event: Request,
  repository: () => Pick<ScenarioRepository, 'read'>,
  now: () => number,
  maxAgeMs: number,
  writer?: BriefingWriter,
) {
  const input = briefingRequestSchema.safeParse(jsonBody(event))
  if (
    !input.success ||
    !header(event, 'content-type') ||
    Object.keys(event.queryStringParameters ?? {}).length
  )
    return invalid
  try {
    const current = await repository().read()
    if (!current) return failure(404, 'NOT_FOUND', 'Scenario not found.')
    const plan = preview(scenarioSchema.parse(current), now(), undefined, {
      ...defaultPolicy,
      maxAgeMs,
    })
    const expected = header(event, 'x-plan-revision')
    if (expected !== undefined && expected !== planRevision(plan))
      return failure(409, 'CONFLICT', 'Refresh the allocation before requesting a briefing.')
    return success(await explain(briefingSource(plan), writer, now))
  } catch {
    // Without a valid scenario there is no safe explanation, even in rules mode.
    return unavailable
  }
}
