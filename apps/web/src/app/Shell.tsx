import { useState, type ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { Dialog } from '../components/Dialog'
import { displayDate, type Snapshot } from '../features/scenario/snapshot'
import { pages, type Page } from './navigation'

function Brand() {
  return (
    <div className="brand">
      <img src="/shield.svg" width="32" height="36" alt="" />
      <span>
        WinterShield <b>AI</b>
      </span>
    </div>
  )
}

function Navigation({ page, count, close }: { page: Page; count: number; close?: () => void }) {
  const link = (id: Page) => (
    <a
      key={id}
      href={'#/' + id}
      aria-current={id === page ? 'page' : undefined}
      onClick={close}
      title={pages[id].name}
    >
      <Icon name={pages[id].icon} size={19} />
      <span>{pages[id].name}</span>
      {id === 'relief-queue' && count > 0 && (
        <small>
          {' '}
          {count}
          <span className="sr"> shelters</span>
        </small>
      )}
    </a>
  )
  return (
    <nav aria-label="Main">
      <p className="eyebrow">Workspace</p>
      {link('overview')}
      {link('relief-queue')}
      {link('dispatches')}
      {link('activity')}
      <div className="night" aria-hidden="true" />
      <div className="utility">{link('system-status')}</div>
    </nav>
  )
}

export function Shell({
  page,
  data,
  scenario,
  children,
}: {
  page: Page
  data: Snapshot | null
  scenario: boolean
  children: ReactNode
}) {
  const [compact, setCompact] = useState(false)
  const [mobile, setMobile] = useState(false)
  const count = scenario && data ? data.sites.length : 0
  return (
    <div className={'shell' + (compact ? ' compact' : '')}>
      <a
        className="skip"
        href="#workspace"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('workspace')?.focus()
        }}
      >
        Skip to content
      </a>
      <aside className="sidebar">
        <Brand />
        <Navigation page={page} count={count} />
      </aside>
      <div className="work-area">
        <header className="bar">
          <button
            className="icon-button collapse"
            aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!compact}
            onClick={() => setCompact(!compact)}
          >
            <Icon name="panel" size={20} />
          </button>
          <button
            className="icon-button mobile-menu"
            aria-label="Open navigation"
            aria-haspopup="dialog"
            onClick={() => setMobile(true)}
          >
            <Icon name="menu" size={21} />
          </button>
          <span className="room-name">Winter Dispatch Room</span>
          <Brand />
          <div className="bar-meta">
            {scenario && (
              <>
                <span className="scenario-tag">
                  <Icon name="flask" size={15} />
                  <span className="wide-meta">Scenario · Simulated data</span>
                  <span className="narrow-meta">Simulated scenario</span>
                </span>
                {data && (
                  <time dateTime={data.updatedAt}>
                    <Icon name="calendar" size={16} />
                    {displayDate(data.updatedAt, 'day')}
                  </time>
                )}
              </>
            )}
            {page === 'system-status' && <span>System status</span>}
          </div>
        </header>
        {children}
      </div>
      {mobile && (
        <Dialog title="Winter Dispatch Room" drawer onClose={() => setMobile(false)}>
          <Navigation page={page} count={count} close={() => setMobile(false)} />
        </Dialog>
      )}
    </div>
  )
}
