import { useEffect, useState, type RefObject } from 'react'
import { Shell } from '../app/Shell'
import { SystemStatus } from '../app/SystemStatus'
import type { Page } from '../app/navigation'
import { Icon } from '../components/Icon'
import { Workspace } from '../features/workflow/Workspace'
import type { Snapshot } from '../features/scenario/snapshot'
import type { Settings } from './config'
import { createLogin, type Session } from './session'

type Stage = 'checking' | 'signed-out' | 'failed' | 'forbidden' | 'expired' | 'leaving'
const message: Record<Stage, string> = {
  checking: 'Checking sign-in…',
  'signed-out': 'Use your assigned coordinator account to open the shared inventory.',
  failed: 'Sign-in could not be verified. Allow session storage and try again.',
  forbidden: 'Coordinator access is required. Sign out to change accounts.',
  expired: 'Your session expired. Sign in again to review the latest inventory.',
  leaving: 'Signing out…',
}

export default function CoordinatorRoom({
  page,
  settings,
  main,
}: {
  page: Page
  settings: Settings
  main: RefObject<HTMLElement | null>
}) {
  const [login] = useState(() => {
    try {
      return createLogin(settings)
    } catch {
      return null
    }
  })
  const [stage, setStage] = useState<Stage>('checking')
  const [session, setSession] = useState<Session | null>(null)
  const [data, setData] = useState<Snapshot | null>(null)

  useEffect(() => {
    const url = new URL(window.location.href)
    const callback =
      url.searchParams.has('code') || url.searchParams.has('error') || url.searchParams.has('state')
    if (callback) history.replaceState(null, '', url.pathname)
    if (!login) {
      setStage('failed')
      return
    }
    if (!callback) {
      setStage('signed-out')
      return
    }
    let active = true
    login
      .callback(url.href)
      .then((value) => {
        if (active) setSession(value)
      })
      .catch(() => {
        void login.clear()
        if (active) setStage('failed')
      })
    return () => {
      active = false
    }
  }, [login])

  function close(reason: Stage) {
    setSession(null)
    setData(null)
    setStage(reason)
    if (reason === 'leaving') void login?.signOut()
    else if (reason === 'expired') void login?.clear()
  }
  useEffect(() => {
    if (!session) return
    const check = () => {
      if (Date.now() >= session.expires) close('expired')
    }
    const timer = window.setTimeout(check, Math.max(0, session.expires - Date.now() + 10))
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [session])

  const status = page === 'system-status'
  if (!status && !session)
    return (
      <main ref={main} tabIndex={-1} className="access-page">
        <section className="access sheet">
          <div className="access-art" aria-hidden="true">
            <img src="/shield.svg" width="68" height="76" alt="" />
          </div>
          <div className="access-body">
            <p className="eyebrow">WinterShield AI · Dispatch Room</p>
            <h1>
              {stage === 'forbidden'
                ? 'Access restricted'
                : stage === 'expired'
                  ? 'Session expired'
                  : 'Coordinator sign-in'}
            </h1>
            <p role={stage === 'failed' || stage === 'forbidden' ? 'alert' : 'status'}>
              {message[stage]}
            </p>
            {stage === 'forbidden' ? (
              <button className="secondary" onClick={() => close('leaving')}>
                Sign out
              </button>
            ) : (
              stage !== 'checking' &&
              stage !== 'leaving' && (
                <button
                  className="primary"
                  onClick={() => {
                    if (!login) {
                      window.location.reload()
                      return
                    }
                    setStage('checking')
                    void login.signIn().catch(() => setStage('failed'))
                  }}
                >
                  {login ? 'Sign in with Amazon Cognito' : 'Try again'} <Icon name="arrow" />
                </button>
              )
            )}
            <div className="access-note">
              <Icon name="flask" size={17} /> Demo scenario, no real shelter data
            </div>
            <a href="#/system-status" className="text-link">
              Open system status <Icon name="next" size={14} />
            </a>
          </div>
        </section>
      </main>
    )
  return (
    <Shell page={page} scenario={!!session && !status} data={data}>
      <main id="workspace" ref={main} tabIndex={-1}>
        {session && (
          <div className="session-bar">
            <span>
              <Icon name="lock" size={15} /> Coordinator workspace
            </span>
            <button className="text-link" onClick={() => close('leaving')}>
              Sign out
            </button>
          </div>
        )}
        {status ? (
          <SystemStatus />
        ) : session ? (
          <Workspace
            page={page}
            session={session}
            base={settings.api}
            onSnapshot={setData}
            onDenied={(status) => close(status === 401 ? 'expired' : 'forbidden')}
          />
        ) : null}
      </main>
    </Shell>
  )
}
