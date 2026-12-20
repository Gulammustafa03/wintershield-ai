import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  Action,
  ActivityList,
  DispatchList,
  Pending,
  PreviewRequest,
} from '@wintershield/contracts'
import type { Page } from '../../app/navigation'
import type { Session } from '../../auth/session'
import { Dialog } from '../../components/Dialog'
import { Operations } from '../Operations'
import type { Snapshot } from '../scenario/snapshot'
import { ScenarioState } from '../scenario/ScenarioState'
import { ApiFailure, coordinatorApi, retryStore } from './api'
import { Audit, Board, statusName } from './Board'

type Props = {
  page: Exclude<Page, 'system-status'>
  session: Session
  base: string
  onSnapshot: (data: Snapshot | null) => void
  onDenied: (status: number) => void
}
type WorkspaceData = { snapshot: Snapshot; dispatches: DispatchList; activity: ActivityList }
type Simulation = PreviewRequest['whatIf']
type Screen =
  'loading' | 'ready' | 'failed' | 'sending' | 'uncertain' | 'conflict' | 'invalid' | 'storage'

function WhatIf({ data, preview }: { data: Snapshot; preview: (options?: Simulation) => void }) {
  return (
    <details className="simulation sheet" open={data.whatIf}>
      <summary>
        {data.whatIf
          ? 'What-if preview · Reservations disabled'
          : 'Explore a different supply or forecast'}
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          const minCByShelter = Object.fromEntries(
            data.all.flatMap(({ shelterId }) => {
              const field = form.get(shelterId)
              return field ? [[shelterId, Number(field)]] : []
            }),
          )
          preview({
            available: Number(form.get('available')),
            ...(Object.keys(minCByShelter).length ? { minCByShelter } : {}),
          })
        }}
      >
        <label>
          Available blankets
          <input
            className="field"
            name="available"
            type="number"
            defaultValue={data.available}
            required
            min="0"
            max="1000000000"
          />
        </label>
        {data.all.map((site) => (
          <label key={site.shelterId}>
            {site.displayName} (°C)
            <input
              className="field"
              name={site.shelterId}
              type="number"
              step="any"
              min="-100"
              max="70"
              placeholder="Unchanged"
              defaultValue={
                data.sites.find(
                  (s) => s.shelterId === site.shelterId && s.weather.status === 'WHAT_IF',
                )?.weather.minC ?? ''
              }
            />
          </label>
        ))}
        <button className="primary">Preview only</button>
        <button type="button" className="secondary" onClick={() => preview()}>
          Reset preview
        </button>
        <p>Simulated values only. This preview will not change shared inventory.</p>
      </form>
    </details>
  )
}

export function Workspace({ page, session, base, onSnapshot, onDenied }: Props) {
  const api = useMemo(() => coordinatorApi(base, session), [base, session])
  const pending = useMemo(() => {
    try {
      return retryStore(window.sessionStorage, base, session.subject)
    } catch {
      return null
    }
  }, [base, session])
  const [screen, setScreen] = useState<Screen>('loading')
  const [data, setData] = useState<WorkspaceData | null>(null)
  const [message, setMessage] = useState('')
  const [paging, setPaging] = useState(false)
  const current = useRef<AbortController | null>(null)
  const sending = useRef(false)
  const [retry, setRetry] = useState<Pending | null>(null)

  function begin() {
    current.current?.abort()
    const request = new AbortController()
    current.current = request
    setPaging(false)
    return request.signal
  }
  function denied(error: unknown) {
    if (error instanceof ApiFailure && (error.status === 401 || error.status === 403)) {
      onDenied(error.status)
      return true
    }
    return false
  }
  async function load(whatIf?: Simulation, notice = '') {
    const signal = begin()
    setScreen('loading')
    setMessage(notice)
    setData(null)
    onSnapshot(null)
    try {
      const [snapshot, dispatches, activity] = await Promise.all([
        api.snapshot(signal, whatIf),
        api.dispatches(signal),
        api.activity(signal),
      ])
      if (signal.aborted) return
      setData({ snapshot, dispatches, activity })
      onSnapshot(snapshot)
      setScreen('ready')
    } catch (error) {
      if (!signal.aborted && !denied(error)) setScreen('failed')
    }
  }
  useEffect(() => {
    try {
      if (!pending) throw new Error()
      const saved = pending.read()
      if (saved) {
        setRetry(saved)
        setScreen('uncertain')
      } else void load()
    } catch {
      setScreen('storage')
    }
    return () => current.current?.abort()
  }, [api, pending])

  async function send(command: Pending) {
    if (sending.current) return
    sending.current = true
    const signal = begin()
    setMessage('')
    setScreen('sending')
    try {
      if (!pending) throw new Error()
      pending.write(command)
    } catch {
      sending.current = false
      setScreen('storage')
      return
    }
    try {
      const result = await api.send(command, signal)
      if (signal.aborted) return
      pending.clear()
      setRetry(null)
      void load(
        undefined,
        statusName[result.status] +
          ' · ' +
          result.qty +
          ' blankets. Dispatch ' +
          result.id.slice(0, 8) +
          '.',
      )
    } catch (error) {
      if (signal.aborted) return
      if (denied(error)) return
      if (error instanceof ApiFailure && [400, 404, 409].includes(error.status)) {
        try {
          pending.clear()
        } catch {
          setScreen('storage')
          return
        }
        setRetry(null)
        setScreen(error.status === 409 ? 'conflict' : 'invalid')
      } else {
        setRetry(command)
        setScreen('uncertain')
      }
    } finally {
      sending.current = false
    }
  }
  const submit = (action: Action) => void send({ action, key: crypto.randomUUID() })
  async function more(kind: 'activity' | 'dispatches') {
    const cursor = data?.[kind].nextCursor
    if (!data || paging || !cursor) return
    const signal = begin()
    setPaging(true)
    setMessage('')
    try {
      if (kind === 'dispatches') {
        const next = await api.dispatches(signal, cursor)
        if (!signal.aborted)
          setData({
            ...data,
            dispatches: { ...next, items: [...data.dispatches.items, ...next.items] },
          })
      } else {
        const next = await api.activity(signal, cursor)
        if (!signal.aborted)
          setData({
            ...data,
            activity: { ...next, items: [...data.activity.items, ...next.items] },
          })
      }
    } catch (error) {
      if (!signal.aborted && !denied(error)) setMessage('Could not load more records. Try again.')
    } finally {
      if (!signal.aborted) setPaging(false)
    }
  }
  if (screen === 'storage')
    return (
      <section className="sheet empty" role="alert">
        <h1>Retry storage unavailable</h1>
        <p>
          Allow session storage in this tab and reload before submitting changes. Check dispatch
          history for any previous request.
        </p>
      </section>
    )
  if (screen === 'sending')
    return (
      <section className="sheet empty" role="status">
        <h1>Saving dispatch…</h1>
      </section>
    )
  if (screen === 'uncertain' && retry)
    return (
      <section className="sheet empty" role="alert">
        <h1>Dispatch result unconfirmed</h1>
        <p>
          {retry.action.kind === 'reserve'
            ? 'Reserve ' +
              retry.action.body.qty +
              ' blankets for shelter ' +
              retry.action.body.shelterId
            : 'Dispatch ' +
              retry.action.id.slice(0, 8) +
              ' · ' +
              statusName[retry.action.body.toStatus]}
        </p>
        <p>
          The request may already have been saved. Retry the same request to retrieve its result
          without duplicating it.
        </p>
        <button className="primary" onClick={() => void send(retry)}>
          Retry same request
        </button>
        <button
          className="secondary"
          onClick={() => {
            try {
              pending?.clear()
              setRetry(null)
              void load(
                undefined,
                'Retry dismissed. Check dispatch history before submitting another action.',
              )
            } catch {
              setScreen('storage')
            }
          }}
        >
          Dismiss retry and refresh
        </button>
      </section>
    )
  if (screen === 'conflict' || screen === 'invalid') {
    const refresh = () =>
      void load(undefined, 'Review the refreshed data before confirming a new action.')
    return (
      <Dialog
        title={screen === 'conflict' ? 'Dispatch conflict' : 'Request declined'}
        onClose={refresh}
      >
        <div className="dialog-content">
          <p>
            {screen === 'conflict'
              ? 'Stock, evidence or dispatch details changed, or the request key was already used.'
              : 'The request is invalid or the record is unavailable.'}{' '}
            Refresh and review the latest records. No action will be retried automatically.
          </p>
          <button className="primary" onClick={refresh}>
            Refresh workspace
          </button>
        </div>
      </Dialog>
    )
  }
  if (screen === 'failed')
    return (
      <section className="sheet empty" role="alert">
        <h1>Workspace unavailable</h1>
        <p>{message}</p>
        <p>
          Could not load a consistent set of scenario records. Check the connection and refresh.
        </p>
        <button className="primary" onClick={() => void load()}>
          Try again
        </button>
      </section>
    )
  if (!data || screen !== 'ready')
    return <ScenarioState state="loading" retry={() => void load()} />
  const { snapshot, activity, dispatches } = data
  if (snapshot.whatIf && (page === 'dispatches' || page === 'activity')) {
    return (
      <section className="sheet empty">
        <h1>What-if preview active</h1>
        <p>
          Reset the preview to inspect shared dispatches and recorded activity. No changes have been
          saved.
        </p>
        <button className="primary" onClick={() => void load()}>
          Reset preview
        </button>
        <a href="#/relief-queue" className="text-link">
          Return to preview
        </a>
      </section>
    )
  }
  return (
    <>
      <div className="sync">
        <span role="status">
          {message ||
            (snapshot.whatIf ? 'What-if preview · Unsaved' : 'Shared scenario · Changes are saved')}
        </span>
        <button className="text-link" onClick={() => void load()}>
          Refresh workspace
        </button>
      </div>
      <Operations
        key={page}
        page={page}
        data={snapshot}
        workflow={{
          briefing: async (signal, revision) => {
            try {
              return await api.briefing(signal, revision)
            } catch (error) {
              if (!signal.aborted) denied(error)
              throw error
            }
          },
          confirm: (body) => submit({ kind: 'reserve', body }),
          controls:
            page === 'relief-queue' || snapshot.whatIf ? (
              <WhatIf data={snapshot} preview={load} />
            ) : null,
          activity: (
            <Audit
              data={snapshot}
              list={activity}
              loading={paging}
              full={page === 'activity'}
              more={() => void more('activity')}
            />
          ),
          dispatches: (
            <Board
              data={snapshot}
              list={dispatches}
              loading={paging}
              more={() => void more('dispatches')}
              submit={submit}
            />
          ),
        }}
      />
    </>
  )
}
