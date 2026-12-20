import {
  briefingTextSchema,
  type Briefing,
  type BriefingText,
  type Plan,
} from '@wintershield/contracts'
import { weights } from './planning.ts'

type Preview = Omit<Plan, 'scenarioId'>
const blankets = (count: number) => count + ' ' + (count === 1 ? 'blanket' : 'blankets')

// Only validated counts, derived signals and fixed labels can cross the model boundary.
// Never copy a full row, user identity, shelter name, external source string or timestamp.
export function briefingSource(plan: Preview) {
  if (plan.whatIf) throw new Error('Briefing requires the current plan')
  const { ranked, unmetBefore, unmetAfter, available, proposed, remaining } = plan
  const first = ranked[0]
  const missing = ranked.filter((r) => r.weather.status === 'MISSING').length
  const stale = ranked.filter((r) => r.weather.status === 'STALE').length
  const partial = ranked.filter((r) => r.qty > 0 && r.unmet > 0).length
  const unfunded = ranked.filter((r) => r.qty === 0).length
  const facts = {
    available,
    proposed,
    unmetBefore,
    unmetAfter,
    remaining,
    openRequests: ranked.length,
    partial,
    unfunded,
    missing,
    stale,
    source: plan.mode,
    leadingFactors: first
      ? {
          cold: first.components.coldSignal,
          need: first.components.needSignal,
          vulnerability: first.components.vulnerability,
        }
      : null,
  }
  const summaries = !first
    ? [
        'There are no open blanket requests in the current queue.',
        'The current plan requires no additional blankets.',
      ]
    : available === 0
      ? [
          `No stock is available to cover the open demand for ${blankets(unmetBefore)}.`,
          `All ${unmetBefore} requested blankets remain outstanding.`,
        ]
      : [
          `The plan could supply ${proposed} of ${unmetBefore} blankets still needed. The remaining gap would be ${blankets(unmetAfter)}.`,
          `Of ${blankets(available)} available, the plan proposes ${proposed}. The remaining gap would be ${blankets(unmetAfter)}.`,
        ]

  const priority = !first
    ? 'Reserved and delivered quantities already count toward each request.'
    : first.weather.minC === null
      ? 'The leading request is scored on its open gap and vulnerability indicator because its temperature evidence is unusable.'
      : `The top request is ranked by overnight temperature (${weights.cold * 100}%), open need (${weights.need * 100}%) and the site's vulnerability indicator (${weights.vulnerability * 100}%).`
  const reasons = [priority]
  if (first) {
    reasons.push(
      `The first shelter needs ${blankets(first.gap)}. The plan assigns it ${first.qty}.`,
    )
    if (
      first.weather.minC !== null &&
      ranked.every((row) => row.weather.minC !== null && row.weather.minC >= first.weather.minC!)
    )
      reasons.push('The leading request also has the lowest overnight temperature in the queue.')
    if (partial)
      reasons.push('The remaining supply covers only part of a request before stock runs out.')
    if (unfunded)
      reasons.push(
        unfunded === 1
          ? 'One open request receives no blankets in this proposal.'
          : `${unfunded} open requests receive no blankets in this proposal.`,
      )
    if (!unmetAfter) reasons.push('The available stock covers every open gap in this proposal.')
  } else reasons.push(`The full available balance of ${blankets(remaining)} stays in inventory.`)

  const source =
    plan.mode === 'SCENARIO'
      ? 'Weather inputs are synthetic.'
      : 'Weather inputs are checked against the configured freshness limit.'
  const warnings = [
    !first
      ? 'This snapshot has no open requests to rank.'
      : plan.reviewRequired
        ? `${source} Missing or stale evidence requires review before reservation.`
        : source,
    'This is an illustrative plan. Only a coordinator can confirm a reservation.',
  ]
  return { facts, summaries, reasons, warnings }
}
export type BriefingSource = ReturnType<typeof briefingSource>

export function rulesBriefing(source: BriefingSource, now: number): Briefing {
  const { summaries, reasons, warnings } = source
  return {
    mode: 'rules',
    generatedAt: new Date(now).toISOString(),
    summary: summaries[0]!,
    reasons: reasons.length > 3 ? [reasons[0]!, reasons[1]!, reasons.at(-1)!] : reasons,
    warnings,
  }
}

// Extractive generation keeps the exact facts intact. A plausible but unsupported
// number, a new instruction, or an omitted evidence warning invalidates the entire reply.
export function groundedText(text: string, source: BriefingSource): BriefingText | null {
  if (text.length > 3000) return null
  const parsed = briefingTextSchema.safeParse(JSON.parse(text))
  if (!parsed.success) return null
  const { summary, reasons, warnings } = parsed.data
  if (
    !source.summaries.includes(summary) ||
    !reasons.includes(source.reasons[0]!) ||
    !reasons.every((reason) => source.reasons.includes(reason)) ||
    new Set(reasons).size !== reasons.length ||
    reasons.length < 2 ||
    warnings.length !== source.warnings.length ||
    !source.warnings.every((warning) => warnings.includes(warning))
  )
    return null
  return parsed.data
}
