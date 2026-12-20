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
          {data.whatIf
            ? 'What-if forecast. No changes saved.'
            : data.mode === 'SCENARIO'
              ? 'Synthetic forecast for the Delhi scenario. No live readings or official alerts.'
              : 'Forecast evidence for a simulated exercise. No official alerts.'}
        </p>
        <ul className="weather-list">
          {data.sites.map(({ weather, displayName, localityLabel, shelterId }) => (
            <li key={shelterId}>
              <div>
                <strong>{displayName}</strong>
                <p>{localityLabel} · Overnight low</p>
                <p>
                  {weather.source ?? 'No source'} · {weather.status}
                </p>
                {weather.observedAt && (
                  <p>Observed {displayDate(weather.observedAt, 'stamp')} IST</p>
                )}
                {weather.forecastFor && (
                  <p>Forecast for {displayDate(weather.forecastFor, 'stamp')} IST</p>
                )}
                {weather.fetchedAt && <p>Fetched {displayDate(weather.fetchedAt, 'stamp')} IST</p>}
              </div>
              <b>{weather.minC === null ? 'Review' : weather.minC + '°C'}</b>
            </li>
          ))}
        </ul>
        {data.mode === 'SCENARIO' && !data.whatIf && (
          <p className="footnote">demo-v1 · Synthetic</p>
        )}
      </div>
    </Dialog>
  )
}
