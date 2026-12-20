import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { settings, hasAuthConfig } from '../auth/config'
import { currentPage, pages } from './navigation'
import { SystemStatus } from './SystemStatus'
import { Shell } from './Shell'
import { Operations } from '../features/Operations'
import { ScenarioState } from '../features/scenario/ScenarioState'
import type { Snapshot } from '../features/scenario/snapshot'

const CoordinatorRoom = lazy(() => import('../auth/CoordinatorRoom'))
const demo = (import.meta.env.DEV && !hasAuthConfig) || import.meta.env.MODE === 'demo'
type Resource =
  { status: 'ready'; data: Snapshot } | { status: 'loading' | 'error' | 'unavailable' }

export function App() {
  const [page, setPage] = useState(() => currentPage(window.location.hash))
  const [attempt, setAttempt] = useState(0)
  const [resource, setResource] = useState<Resource>({ status: demo ? 'loading' : 'unavailable' })
  const main = useRef<HTMLElement>(null)
  const statusPage = page === 'system-status'
  const ready = resource.status === 'ready'
  useEffect(() => {
    function navigate() {
      setPage(currentPage(window.location.hash))
      main.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    document.title = pages[page].name + ' · WinterShield AI'
  }, [page])

  useEffect(() => {
    if (!demo || statusPage || ready) return
    const controller = new AbortController()
    const { signal } = controller
    import('../features/scenario/loadDemo')
      .then((module) => module.loadDemo(signal))
      .then((data) => {
        if (!signal.aborted) setResource({ status: 'ready', data })
      })
      .catch(() => {
        if (!signal.aborted) setResource({ status: 'error' })
      })
    return () => controller.abort()
  }, [statusPage, ready, attempt])

  if (settings)
    return (
      <Suspense fallback={<p role="status">Loading sign-in…</p>}>
        <CoordinatorRoom settings={settings} page={page} main={main} />
      </Suspense>
    )
  return (
    <Shell
      page={page}
      scenario={demo && !statusPage}
      data={resource.status === 'ready' ? resource.data : null}
    >
      <main id="workspace" ref={main} tabIndex={-1}>
        {statusPage ? (
          <SystemStatus />
        ) : resource.status === 'ready' ? (
          <Operations key={page} page={page} data={resource.data} />
        ) : (
          <ScenarioState
            state={resource.status}
            retry={() => {
              setResource({ status: 'loading' })
              setAttempt((n) => n + 1)
            }}
          />
        )}
      </main>
    </Shell>
  )
}
