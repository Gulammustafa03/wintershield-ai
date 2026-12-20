import type { Briefing } from '@wintershield/contracts'
import { groundedText, rulesBriefing, type BriefingSource } from '../domain/briefing.ts'

export type BriefingWriter = (source: BriefingSource, signal: AbortSignal) => Promise<string>
export const briefingBudgetMs = 2200

export async function explain(
  source: BriefingSource,
  writer: BriefingWriter | undefined,
  now: () => number,
): Promise<Briefing> {
  if (writer) {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      // Bound the whole operation, even if a client is still resolving credentials.
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort()
          reject(new Error('Briefing deadline exceeded'))
        }, briefingBudgetMs)
      })
      const output = await Promise.race([writer(source, controller.signal), deadline])
      const text = groundedText(output, source)
      if (text) return { ...text, mode: 'bedrock', generatedAt: new Date(now()).toISOString() }
    } catch {
      // A provider failure or unusable response must not leak any provider output.
    } finally {
      clearTimeout(timer)
    }
  }
  return rulesBriefing(source, now())
}
