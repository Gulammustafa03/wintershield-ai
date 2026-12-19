import { useState } from 'react'
import type { Page } from '../app/navigation'
import { Icon } from '../components/Icon'
import { Metrics } from './Overview'
import { Activity } from './activity/Activity'
import { ShelterQueue } from './queue/ShelterQueue'
import { Allocation } from './allocation/Allocation'
import { Weather } from './scenario/Weather'
import { displayDate, type Snapshot } from './scenario/snapshot'

const titles = {
  overview: 'Tonight’s relief queue',
  'relief-queue': 'Relief queue',
  activity: 'Activity',
  dispatches: 'Dispatches',
}
export function Operations({
  page,
  data,
}: {
  page: Exclude<Page, 'system-status'>
  data: Snapshot
}) {
  const [weather, setWeather] = useState(false)
  const queue = page === 'overview' || page === 'relief-queue'
  return (
    <>
      <div className="heading">
        <div>
          <h1>{titles[page]}</h1>
          <p>
            <Icon name="pin" size={15} />
            Delhi, India <i /> {data.sites.length} shelters <i />{' '}
            <span className="wide-meta">Blanket distribution</span>
            <span className="narrow-meta">{displayDate(data.updatedAt, 'day')}</span>
          </p>
        </div>
        {queue && data.sites.length > 0 && (
          <button className="weather" aria-haspopup="dialog" onClick={() => setWeather(true)}>
            <Icon name="cloud" size={24} />
            <span>
              <strong>
                {data.low}–{data.high}°C
              </strong>{' '}
              Overnight lows
            </span>
            <Icon name="next" size={15} />
          </button>
        )}
      </div>
      {page === 'overview' && <Metrics data={data} />}
      {queue && (
        <div className="workspace-grid">
          <ShelterQueue sites={data.sites} full={page === 'relief-queue'} />
          <Allocation data={data} />
          {page === 'overview' && <Activity data={data} />}
        </div>
      )}
      {page === 'activity' && <Activity data={data} full />}
      {page === 'dispatches' && (
        <section className="sheet empty">
          <Icon name="truck" size={36} />
          <h2>No dispatches yet</h2>
          <p>
            The scenario contains no shipments. Creating or updating dispatches is unavailable in
            this preview.
          </p>
          <a className="text-link" href="#/relief-queue">
            View relief queue <Icon name="arrow" />
          </a>
        </section>
      )}
      <div className="source-line">
        <Icon name="flask" size={15} />
        <span>Scenario · Synthetic shelter and weather data</span>
        {data.sites.length > 0 && (
          <button className="text-link" aria-haspopup="dialog" onClick={() => setWeather(true)}>
            Weather source <Icon name="next" size={14} />
          </button>
        )}
      </div>
      {weather && <Weather data={data} onClose={() => setWeather(false)} />}
    </>
  )
}
