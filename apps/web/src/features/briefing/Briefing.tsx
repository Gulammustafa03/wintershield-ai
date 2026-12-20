import { useEffect, useRef, useState } from 'react'
import { planRevision, type Briefing } from '@wintershield/contracts'
import { briefingSource, rulesBriefing } from '@wintershield/api/briefing'
import { Dialog } from '../../components/Dialog'
import { Icon } from '../../components/Icon'
import { displayDate, type Snapshot } from '../scenario/snapshot'
import { ApiFailure } from '../workflow/api'

export type LoadBriefing = (signal: AbortSignal, revision: string) => Promise<Briefing>
type State = 'loading' | 'error' | 'stale' | Briefing

export function BriefingButton({ data, load }: { data: Snapshot; load: LoadBriefing | undefined }) {
  const [state, setState] = useState<State | null>(null)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  function close() {
    active.current?.abort()
    active.current = null
    setState(null)
  }
  async function open() {
    if (active.current || data.whatIf) return
    const controller = new AbortController()
    active.current = controller
    setState('loading')
    try {
      const result = load
        ? await load(controller.signal, planRevision(data.plan))
        : rulesBriefing(briefingSource(data.plan), Date.now())
      if (!controller.signal.aborted) setState(result)
    } catch (error) {
      if (!controller.signal.aborted)
        setState(error instanceof ApiFailure && error.status === 409 ? 'stale' : 'error')
    } finally {
      if (active.current === controller) active.current = null
    }
  }

  return (
    <>
      <button
        className="briefing-button text-link"
        aria-haspopup="dialog"
        onClick={() => void open()}
      >
        <Icon name="document" size={17} /> View allocation briefing <Icon name="next" size={15} />
      </button>
      {state && (
        <Dialog title="Allocation briefing" onClose={close}>
          <div className="dialog-content briefing">
            {state === 'loading' ? (
              <p role="status">Checking the current allocation…</p>
            ) : state === 'stale' ? (
              <p role="alert">
                The plan has changed. Close this briefing and refresh the workspace before reviewing
                it again.
              </p>
            ) : state === 'error' ? (
              <>
                <p role="alert">
                  The briefing is unavailable. You can still review the allocation.
                </p>
                <button className="secondary" onClick={() => void open()}>
                  Retry briefing
                </button>
              </>
            ) : (
              <BriefingReport briefing={state} data={data} />
            )}
            <button className="secondary" onClick={close}>
              Back to allocation
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}

export function BriefingReport({ briefing, data }: { briefing: Briefing; data: Snapshot }) {
  const rules = briefing.mode === 'rules'
  return (
    <>
      <div className="briefing-meta" role="status">
        <strong>{rules ? 'Rule-based explanation' : 'Bedrock'}</strong>
        <time dateTime={briefing.generatedAt}>
          {displayDate(briefing.generatedAt, 'stamp')} IST
        </time>
      </div>
      <div>
        <p className="briefing-lead">{briefing.summary}</p>
        <p className="briefing-caption">
          {rules
            ? 'Calculated from the allocation rules. No AI text used.'
            : 'Bedrock selected and ordered facts verified against the plan.'}
        </p>
      </div>
      <dl className="briefing-numbers" aria-label="Calculated quantities in blankets">
        <div>
          <dt>Open need</dt>
          <dd>{data.outstanding}</dd>
        </div>
        <div>
          <dt>Proposed</dt>
          <dd>{data.proposed}</dd>
        </div>
        <div>
          <dt>Unmet</dt>
          <dd>{data.unmet}</dd>
        </div>
      </dl>
      <section>
        <h3>Why this allocation?</h3>
        <ul>
          {briefing.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </section>
      <aside className="briefing-limits" aria-label="Limitations">
        {briefing.warnings.map((warning) => (
          <p key={warning}>{warning}</p>
        ))}
        <p>Simulated relief exercise. No official risk assessment.</p>
      </aside>
      <details className="briefing-evidence">
        <summary>Sources and timestamps · IST</summary>
        <p>Scenario updated {displayDate(data.updatedAt, 'stamp')}</p>
        {data.sites.map((site) => (
          <div key={site.shelterId}>
            <strong>{site.displayName}</strong>
            <p>
              {site.weather.source ?? 'No weather source'} · {site.weather.status}
            </p>
            {site.weather.observedAt && (
              <p>Observed {displayDate(site.weather.observedAt, 'stamp')}</p>
            )}
            {site.weather.forecastFor && (
              <p>Forecast for {displayDate(site.weather.forecastFor, 'stamp')}</p>
            )}
            {site.weather.fetchedAt && (
              <p>Fetched {displayDate(site.weather.fetchedAt, 'stamp')}</p>
            )}
          </div>
        ))}
      </details>
    </>
  )
}
