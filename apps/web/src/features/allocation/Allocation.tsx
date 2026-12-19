import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { Icon } from '../../components/Icon'
import { percent, type Snapshot } from '../scenario/snapshot'

export function Allocation({ data }: { data: Snapshot }) {
  const [review, setReview] = useState(false)
  const { coverage, sites, proposed, requested, unmet } = data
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
          <span>of demand</span>
        </div>
        <div>
          <h3>Potential coverage</h3>
          <p>
            <b>{proposed}</b> of <b>{requested}</b> blankets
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
            <li key={site.SK}>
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
        {proposed ? (
          <button
            type="button"
            className="primary"
            aria-haspopup="dialog"
            onClick={() => setReview(true)}
          >
            Review allocation <Icon name="arrow" />
          </button>
        ) : (
          <p className="notice">No allocation to review.</p>
        )}
      </div>
      {review && <Review data={data} onClose={() => setReview(false)} />}
    </section>
  )
}

export function Review({ data, onClose }: { data: Snapshot; onClose: () => void }) {
  const candidates = data.sites.filter((site) => site.proposed > 0)
  const [key, setKey] = useState(candidates[0]?.SK)
  const site = candidates.find((candidate) => candidate.SK === key)
  return (
    <Dialog title="Review allocation" onClose={onClose}>
      <div className="dialog-content">
        <p className="notice">
          <Icon name="flask" />
          Simulated preview only. Reservations are unavailable and no stock will move.
        </p>
        <fieldset>
          <legend>Choose one proposed allocation</legend>
          {candidates.map((s) => (
            <label key={s.SK} className="choice">
              <input
                type="radio"
                name="shelter"
                value={s.SK}
                checked={key === s.SK}
                onChange={() => setKey(s.SK)}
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
          <button disabled className="primary">
            <Icon name="lock" size={16} />
            Confirm reservation
          </button>
        </div>
      </div>
    </Dialog>
  )
}
