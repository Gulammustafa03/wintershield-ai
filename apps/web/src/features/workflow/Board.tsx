import { useState } from 'react'
import type { Action, ActivityList, Dispatch, DispatchList } from '@wintershield/contracts'
import { Dialog } from '../../components/Dialog'
import { Icon } from '../../components/Icon'
import { displayDate, type Snapshot } from '../scenario/snapshot'

export const statusName = {
  RESERVED: 'Reserved',
  IN_TRANSIT: 'In transit',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}
const commands = {
  IN_TRANSIT: 'Start transit',
  DELIVERED: 'Confirm delivery',
  CANCELLED: 'Cancel reservation',
}
type Target = keyof typeof commands
type Props = { data: Snapshot; more: () => void; loading: boolean }
const name = (data: Snapshot, id: string) =>
  data.all.find((s) => s.shelterId === id)?.displayName ?? id
function More({ more, loading }: Pick<Props, 'more' | 'loading'>) {
  return (
    <button className="secondary more" disabled={loading} onClick={more}>
      {loading ? 'Loading…' : 'Load more'}
    </button>
  )
}

export function Board({
  data,
  list,
  more,
  loading,
  submit,
}: Props & { list: DispatchList; submit: (action: Action) => void }) {
  const [selection, select] = useState<{ dispatch: Dispatch; target: Target } | null>(null)
  const [filter, setFilter] = useState('all')
  const rows = list.items.filter((d) => filter === 'all' || d.status === filter)
  function choice(dispatch: Dispatch, target: Target) {
    return (
      <button
        className={target === 'CANCELLED' ? 'text-link cancel' : 'secondary'}
        aria-haspopup="dialog"
        onClick={() => select({ dispatch, target })}
      >
        {commands[target]}
      </button>
    )
  }
  return (
    <section className="sheet board" aria-label="Dispatch register">
      <div className="sheet-heading">
        <h2>Dispatch register</h2>
        <select
          className="field"
          aria-label="Filter loaded dispatches"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">All statuses</option>
          {Object.entries(statusName).map(([key, value]) => (
            <option key={key} value={key}>
              {value}
            </option>
          ))}
        </select>
      </div>
      <ul>
        {rows.map((d) => (
          <li key={d.id}>
            <div className="record">
              <strong>{name(data, d.shelterId)}</strong>
              <span>
                {d.qty} blankets · {d.id.slice(0, 8)}
              </span>
              <small>
                Created by {d.actorSub} · {displayDate(d.createdAt, 'stamp')} IST
              </small>
            </div>
            <div className="record">
              <strong className={'stage ' + d.status}>{statusName[d.status]}</strong>
              <small>Updated {displayDate(d.updatedAt, 'stamp')} IST</small>
            </div>
            <div className="actions">
              {d.status === 'RESERVED' && (
                <>
                  {choice(d, 'IN_TRANSIT')}
                  {choice(d, 'CANCELLED')}
                </>
              )}
              {d.status === 'IN_TRANSIT' && choice(d, 'DELIVERED')}
            </div>
          </li>
        ))}
      </ul>
      {!rows.length && (
        <div className="empty">
          <Icon name="truck" />
          <h3>
            {list.items.length ? 'No matching dispatches in loaded records' : 'No dispatches yet'}
          </h3>
          <a className="text-link" href="#/relief-queue">
            View relief queue <Icon name="arrow" />
          </a>
        </div>
      )}
      {list.nextCursor && <More more={more} loading={loading} />}
      {selection && (
        <Dialog title={commands[selection.target]} onClose={() => select(null)}>
          <div className="dialog-content">
            <h3>
              {name(data, selection.dispatch.shelterId)} · {selection.dispatch.qty} blankets
            </h3>
            <p>
              {selection.target === 'CANCELLED'
                ? 'Return the reserved blankets to available stock.'
                : selection.target === 'DELIVERED'
                  ? 'Record receipt at the shelter. This closes the dispatch.'
                  : 'Mark the shipment as departing. After this step it cannot be cancelled.'}
            </p>
            <div className="dialog-buttons">
              <button className="secondary" onClick={() => select(null)}>
                Back
              </button>
              <button
                className="primary"
                onClick={() => {
                  select(null)
                  submit({
                    kind: 'transition',
                    id: selection.dispatch.id,
                    body: {
                      toStatus: selection.target,
                      expectedVersion: selection.dispatch.version,
                    },
                  })
                }}
              >
                {commands[selection.target]}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  )
}

export function Audit({
  data,
  list,
  full,
  loading,
  more,
}: Props & { list: ActivityList; full: boolean }) {
  const records = full ? list.items : list.items.slice(0, 3)
  return (
    <section
      className={'sheet activity audit' + (full ? ' full' : '')}
      aria-label="Dispatch activity"
    >
      <div className="sheet-heading">
        <h2>{full ? 'Dispatch history' : 'Operational activity'}</h2>
        {!full && (
          <a className="text-link" href="#/activity">
            View all <Icon name="arrow" />
          </a>
        )}
      </div>
      {!records.length && <p className="footnote">No dispatch activity recorded.</p>}
      <ul>
        {records.map((row) => (
          <li key={row.id}>
            <span className="event-icon">
              <Icon name={row.afterStatus === 'DELIVERED' ? 'check' : 'truck'} />
            </span>
            <div>
              <strong>
                {name(data, row.shelterId)} · {row.qty} blankets
              </strong>
              <span>
                {row.beforeStatus ? statusName[row.beforeStatus] + ' → ' : ''}
                {statusName[row.afterStatus]}
              </span>
              {full && (
                <span>
                  Dispatch {row.dispatchId.slice(0, 8)} · Coordinator {row.actorSub}
                </span>
              )}
            </div>
            <time dateTime={row.at}>{displayDate(row.at, 'stamp')} IST</time>
          </li>
        ))}
      </ul>
      {full && list.nextCursor && <More more={more} loading={loading} />}
    </section>
  )
}
