import { useEffect, useState } from 'react'
import { routes } from '@wintershield/contracts'
import { apiBase, checkHealth } from '../lib/health'

type Check =
  | { state: 'checking' | 'failed' }
  | { state: 'online'; result: Awaited<ReturnType<typeof checkHealth>> }

const titles = { checking: 'Checking API…', failed: 'Check failed', online: 'API online' }

export function SystemStatus() {
  if (import.meta.env.VITE_STATIC_OFFLINE === 'true') {
    return (
      <section className="sheet empty" role="status">
        <h1>API not connected</h1>
        <p>This static package has no API endpoint. Service health has not been checked.</p>
        <a className="text-link" href="#/overview">
          Back to overview
        </a>
      </section>
    )
  }
  return <ApiStatus />
}

function ApiStatus() {
  const [attempt, setAttempt] = useState(0)
  const [check, setCheck] = useState<Check>({ state: 'checking' })
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    checkHealth(signal).then(
      (result) => {
        if (!signal.aborted) setCheck({ state: 'online', result })
      },
      () => {
        if (!signal.aborted) setCheck({ state: 'failed' })
      },
    )
    return () => controller.abort()
  }, [attempt])

  const checking = check.state === 'checking'
  const result = check.state === 'online' ? check.result : null
  const local = import.meta.env.DEV && !apiBase

  function retry() {
    if (checking) return
    setCheck({ state: 'checking' })
    setAttempt((n) => n + 1)
  }

  return (
    <div className="health">
      <span className="environment">
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <rect x="2" y="4" width="20" height="16" rx="3" />
          <path d="m6 9 3 3-3 3m6 0h5" />
        </svg>
        {local ? 'Local development' : apiBase ? 'Configured API' : 'Same-origin API'}
      </span>
      <div className="actions">
        <h1>Service health</h1>
        <button type="button" onClick={retry} aria-disabled={checking}>
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M20 5v6h-6m6-1a8.2 8.2 0 1 0-1 7" />
          </svg>
          Check again
        </button>
      </div>
      <section aria-label="API health check">
        <div className="landscape" role="status" aria-atomic="true">
          <h2 className={check.state}>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" />
              <path d={checking ? 'M12 6v6l4 2' : result ? 'm7 12 3 3 7-7' : 'M12 7v6m0 3v.1'} />
            </svg>
            {titles[check.state]}
          </h2>
          <p>
            {checking ? (
              'Waiting for a response…'
            ) : result ? (
              <>
                Response time <strong>{result.elapsed} ms</strong>
              </>
            ) : (
              'Could not verify API health. Check the connection and try again.'
            )}
          </p>
        </div>
        <dl>
          <div>
            <dt>Endpoint</dt>
            <dd>
              <span className="method">{routes.health.method}</span> {routes.health.path}
            </dd>
          </div>
          <div>
            <dt>HTTP response</dt>
            <dd>{result ? `${result.status} OK` : checking ? 'Pending' : 'Unverified'}</dd>
          </div>
          <div>
            <dt>Checked at</dt>
            <dd>
              {result ? (
                <time dateTime={result.checkedAt.toISOString()}>
                  {result.checkedAt.toLocaleTimeString('en-GB', { timeZoneName: 'short' })}
                </time>
              ) : (
                '—'
              )}
            </dd>
          </div>
          <div>
            <dt>Request ID</dt>
            <dd>{result?.requestId ?? '—'}</dd>
          </div>
        </dl>
      </section>
      {result && local && (
        <p className="mode">
          Local API ·{' '}
          {result.scenario ? 'SCENARIO · demo-v1 · Synthetic data' : 'Scenario mode off'}
        </p>
      )}
    </div>
  )
}
