import { Icon } from '../../components/Icon'
import { Dialog } from '../../components/Dialog'
import { displayDate, type Snapshot } from './snapshot'

export function Weather({ data, onClose }: { data: Snapshot; onClose: () => void }) {
  const first = data.sites[0]
  if (!first) return null
  return (
    <Dialog title="Weather evidence" onClose={onClose}>
      <div className="dialog-content">
        <p className="notice">
          <Icon name="flask" />
          Synthetic forecast for the Delhi scenario. No live readings or official alerts.
        </p>
        <ul className="weather-list">
          {data.sites.map(({ weather, displayName, localityLabel }) => (
            <li key={weather.SK}>
              <div>
                <strong>{displayName}</strong>
                <p>{localityLabel} · Overnight low</p>
              </div>
              <b>{weather.minC}°C</b>
            </li>
          ))}
        </ul>
        <dl className="facts">
          <div>
            <dt>Source</dt>
            <dd>demo-v1 · Synthetic</dd>
          </div>
          <div>
            <dt>Observed</dt>
            <dd>{displayDate(first.weather.observedAt, 'stamp')} IST</dd>
          </div>
          <div>
            <dt>Forecast for</dt>
            <dd>{displayDate(first.weather.forecastFor, 'stamp')} IST</dd>
          </div>
        </dl>
      </div>
    </Dialog>
  )
}
