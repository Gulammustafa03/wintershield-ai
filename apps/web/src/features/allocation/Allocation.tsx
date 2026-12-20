import type { Reservation } from '@wintershield/contracts'
import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { Icon } from '../../components/Icon'
import { percent, type Snapshot } from '../scenario/snapshot'
import { BriefingButton, type LoadBriefing } from '../briefing/Briefing'

type Props = { data: Snapshot; confirm?: ((input: Reservation) => void) | undefined }
export function Allocation({
  data,
  confirm,
  briefing,
}: Props & { briefing?: LoadBriefing | undefined }) {
  const [review, setReview] = useState(false)
  const { coverage, sites, proposed, outstanding, unmet } = data
  return (
    <section className="sheet allocation" aria-label="Allocation preview">
      <div className="sheet-heading">
        <h2>Allocation preview</h2>
        <Icon name="target" size={20} />
      </div>
      <div className="coverage">
        <div className="ring">
          <svg aria-hidden="true" viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="53" />
            <circle
              cx="60"
              cy="60"
              r="53"
              pathLength="100"
              strokeDasharray={`${coverage * 100} 100`}
            />
          </svg>
          <strong>{percent(coverage)}</strong>
          <span>of open need</span>
        </div>
        <div>
          <h3>Potential coverage</h3>
          <p>
            <b>{proposed}</b> of <b>{outstanding}</b> blankets
          </p>
          <p className="shortage">{unmet} still needed</p>
        </div>
      </div>
      <div className="allocation-body">
        <div className="columns">
          <span>Shelter</span>
          <span>Proposed / gap</span>
        </div>
        <ul>
          {sites.map((site) => (
            <li key={site.shelterId}>
              <div>
                <strong>{site.displayName}</strong>
                <span>
                  <b>{site.proposed}</b> / {site.gap}
                </span>
              </div>
              <div className="track" aria-hidden="true">
                <span style={{ width: site.gap ? percent(site.proposed / site.gap) : 0 }} />
              </div>
            </li>
          ))}
        </ul>
        <div className="balance">
          <span>Stock after plan</span>
          <strong>{data.remaining} blankets</strong>
        </div>
        {data.whatIf ? (
          <p className="notice">What-if only. Reset the preview before reserving.</p>
        ) : data.reviewRequired ? (
          <p className="notice">Weather review required. Refresh once the evidence is available.</p>
        ) : proposed ? (
          <button
            type="button"
            className="primary"
            aria-haspopup="dialog"
            onClick={() => setReview(true)}
          >
            Review allocation <Icon name="arrow" />
          </button>
        ) : (
          <p className="notice">
            {outstanding && !data.available ? 'No blankets available.' : 'No allocation to review.'}
          </p>
        )}
      </div>
      {!data.whatIf && <BriefingButton data={data} load={briefing} />}
      {review && <Review data={data} confirm={confirm} onClose={() => setReview(false)} />}
    </section>
  )
}

export function Review({ data, onClose, confirm }: Props & { onClose: () => void }) {
  const candidates = data.sites.filter((site) => site.proposed > 0)
  const [key, setKey] = useState(candidates[0]?.shelterId)
  const site = candidates.find((candidate) => candidate.shelterId === key)
  return (
    <Dialog title="Review allocation" onClose={onClose}>
      <div className="dialog-content">
        <p className="notice">
          <Icon name="flask" />
          {confirm
            ? 'This saves one reservation and changes the shared scenario inventory.'
            : 'Simulated preview only. Reservations are unavailable and no stock will move.'}
        </p>
        <fieldset>
          <legend>Choose one proposed allocation</legend>
          {candidates.map((s) => (
            <label key={s.shelterId} className="choice">
              <input
                type="radio"
                name="shelter"
                value={s.shelterId}
                checked={key === s.shelterId}
                onChange={() => setKey(s.shelterId)}
              />
              <span>{s.displayName}</span>
              <b>{s.proposed}</b>
            </label>
          ))}
        </fieldset>
        {site && (
          <dl className="facts" aria-live="polite">
            <div>
              <dt>Available now</dt>
              <dd>{data.available} blankets</dd>
            </div>
            <div>
              <dt>Proposed reservation</dt>
              <dd>{site.proposed} blankets</dd>
            </div>
            <div>
              <dt>Stock after this reservation</dt>
              <dd>{data.available - site.proposed} blankets</dd>
            </div>
            <div>
              <dt>Remaining shelter gap</dt>
              <dd>{site.gap - site.proposed} blankets</dd>
            </div>
          </dl>
        )}
        <div className="dialog-buttons">
          <button className="secondary" onClick={onClose}>
            Back
          </button>
          <button
            disabled={!confirm || !site?.reservation}
            className="primary"
            onClick={() => {
              if (confirm && site?.reservation) {
                onClose()
                confirm(site.reservation)
              }
            }}
          >
            {!confirm && <Icon name="lock" size={16} />}
            Confirm reservation
          </button>
        </div>
      </div>
    </Dialog>
  )
}
