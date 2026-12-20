import { useState } from 'react'
import { Icon } from '../../components/Icon'
import { displayDate, type Shelter } from '../scenario/snapshot'

const order = {
  Priority: (a: Shelter, b: Shelter) => b.score - a.score,
  'Largest gap': (a: Shelter, b: Shelter) => b.gap - a.gap,
  'Coldest first': (a: Shelter, b: Shelter) =>
    (a.weather.minC ?? Infinity) - (b.weather.minC ?? Infinity),
  'Shelter name': (a: Shelter, b: Shelter) => a.displayName.localeCompare(b.displayName),
}

function Explanation({ site }: { site: Shelter }) {
  const { weather } = site
  return (
    <div className="explanation">
      <dl className="figures">
        <div>
          <dt>Requested</dt>
          <dd>{site.requested}</dd>
        </div>
        <div>
          <dt>Reserved</dt>
          <dd>{site.reserved}</dd>
        </div>
        <div>
          <dt>Delivered</dt>
          <dd>{site.delivered}</dd>
        </div>
        <div>
          <dt>Current gap</dt>
          <dd>{site.gap}</dd>
        </div>
      </dl>
      <h3>Why this priority?</h3>
      <p>{site.reason}</p>
      <p>
        Illustrative score {site.score}/100 · Site vulnerability {site.vulnerability}/1
      </p>
      <p className="evidence">
        {weather.source === 'SYNTHETIC' ? 'Synthetic weather' : (weather.source ?? 'Unavailable')} ·{' '}
        {weather.status}
        {weather.observedAt && <> · Observed {displayDate(weather.observedAt, 'stamp')} IST</>}
        {weather.forecastFor && (
          <> · Forecast for {displayDate(weather.forecastFor, 'stamp')} IST</>
        )}
      </p>
    </div>
  )
}

export function ShelterRow({ site, rank }: { site: Shelter; rank: number }) {
  return (
    <li>
      <details>
        <summary className="queue-grid">
          <span className="rank">
            <span className="sr">Rank </span>
            {String(rank).padStart(2, '0')}
          </span>
          <span className="site">
            <strong>{site.displayName}</strong>
            <small>{site.localityLabel}</small>
          </span>
          <span className="temp">
            <span className="sr">Overnight low </span>
            <Icon name="temperature" size={17} />
            {site.weather.minC === null ? 'Review' : site.weather.minC + '°C'}
          </span>
          <span className="gap">
            <span className="sr">Current gap </span>
            <span className="mobile-label" aria-hidden="true">
              Gap{' '}
            </span>
            {site.gap}
            <span className="sr"> blankets</span>
          </span>
          <span className={'priority ' + site.priority.toLowerCase()}>
            <span className="sr">Priority </span>
            <span className="signal" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <b>{site.score}</b> {site.priority}
          </span>
          <Icon name="down" size={17} />
        </summary>
        <Explanation site={site} />
      </details>
    </li>
  )
}

export function ShelterQueue({ sites, full = false }: { sites: Shelter[]; full?: boolean }) {
  const [sort, setSort] = useState<keyof typeof order>('Priority')
  const [search, setSearch] = useState('')
  const rows = sites
    .filter((site) =>
      [site.displayName, site.localityLabel].some((name) =>
        name.toLowerCase().includes(search.trim().toLowerCase()),
      ),
    )
    .sort(order[sort])
  return (
    <section className={'sheet queue' + (full ? ' full' : '')} aria-label="Shelter queue">
      <div className="sheet-heading">
        {full ? (
          <label className="search">
            <Icon name="search" />
            <input
              type="search"
              value={search}
              placeholder="Search shelters or localities"
              aria-label="Search shelters or localities"
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        ) : (
          <h2>Shelter priority</h2>
        )}
        <label className="sort">
          <Icon name="sort" size={16} />
          <span>{sort}</span>
          <Icon name="down" size={14} />
          <select
            aria-label="Sort shelters"
            value={sort}
            onChange={(e) => setSort(e.target.value as keyof typeof order)}
          >
            {Object.keys(order).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
      </div>
      {rows.length ? (
        <>
          <div className="queue-grid columns" aria-hidden="true">
            <span>#</span>
            <span>Shelter</span>
            <span>Low</span>
            <span>Gap</span>
            <span>Priority</span>
          </div>
          <ol>
            {rows.map((site) => (
              <ShelterRow key={site.shelterId} rank={sites.indexOf(site) + 1} site={site} />
            ))}
          </ol>
        </>
      ) : (
        <div className="empty" role="status">
          <h3>{sites.length ? 'No matching shelters' : 'No requests in this scenario'}</h3>
          {sites.length > 0 && (
            <button className="text-link" onClick={() => setSearch('')}>
              Clear search
            </button>
          )}
        </div>
      )}
      <footer>
        <span>
          <Icon name="info" size={15} /> Illustrative scores
        </span>
        {full ? (
          <span role="status">
            {rows.length} of {sites.length} shelters
          </span>
        ) : (
          <a className="text-link" href="#/relief-queue">
            View relief queue <Icon name="arrow" size={16} />
          </a>
        )}
      </footer>
    </section>
  )
}
