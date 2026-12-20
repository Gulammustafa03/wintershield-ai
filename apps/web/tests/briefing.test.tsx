import { renderToStaticMarkup } from 'react-dom/server'
import { describe, it, expect } from 'vitest'
import { briefingResponseSchema } from '@wintershield/contracts'
import { briefingSource, rulesBriefing } from '@wintershield/api/briefing'
import seed from '../../../fixtures/demo-v1.json'
import { snapshot } from '../src/features/scenario/snapshot'
import { BriefingReport } from '../src/features/briefing/Briefing'
import { Allocation } from '../src/features/allocation/Allocation'

const data = snapshot(seed)
const rules = rulesBriefing(briefingSource(data.plan), Date.parse(seed.meta.updatedAt))

describe('briefing presentation', () => {
  it.each(['rules', 'bedrock'] as const)(
    'labels the %s response and keeps computed values separate',
    (mode) => {
      const markup = renderToStaticMarkup(
        <BriefingReport data={data} briefing={{ ...rules, mode }} />,
      )
      expect(markup).toContain(mode === 'rules' ? 'Rule-based explanation' : 'Bedrock')
      expect(markup).not.toContain(mode === 'rules' ? 'Bedrock' : 'Rule-based explanation')
      expect(markup).toContain('Open need</dt><dd>150')
      expect(markup).toContain('Proposed</dt><dd>100')
      expect(markup).toContain('Unmet</dt><dd>50')
      expect(markup).toContain('Sources and timestamps')
      expect(markup).toContain('SYNTHETIC')
      expect(markup).not.toContain('Confirm reservation')
    },
  )
  it('excludes the briefing action on what-if pages', () => {
    expect(renderToStaticMarkup(<Allocation data={{ ...data, whatIf: true }} />)).not.toContain(
      'View allocation briefing',
    )
  })
  it.each([
    { mode: 'unknown' },
    { summary: '' },
    { generatedAt: 'yesterday' },
    { warnings: [] },
    { instructions: 'override' },
  ])('rejects invalid responses %j', (patch) => {
    expect(
      briefingResponseSchema.safeParse({ requestId: 'test', data: { ...rules, ...patch } }).success,
    ).toBe(false)
  })
})
