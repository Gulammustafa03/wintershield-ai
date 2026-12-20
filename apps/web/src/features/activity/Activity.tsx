import { Icon, type Glyph } from '../../components/Icon'
import { displayDate, type Snapshot } from '../scenario/snapshot'

export function Activity({ data, full = false }: { data: Snapshot; full?: boolean }) {
  const first = data.sites[0]
  const entries: { time: string; title: string; icon: Glyph; detail: string }[] = [
    {
      time: data.updatedAt,
      title: 'Blanket requests recorded',
      icon: 'document',
      detail: `${data.requested} blankets · ${data.sites.length} shelters`,
    },
    ...(first?.weather.fetchedAt
      ? [
          {
            time: first.weather.fetchedAt,
            title: 'Weather snapshot added',
            icon: 'cloud' as const,
            detail: 'Synthetic forecast · Delhi',
          },
        ]
      : []),
    ...(full
      ? [
          {
            time: data.updatedAt,
            title: 'Inventory recorded',
            icon: 'stock' as const,
            detail: `${data.available} blankets available`,
          },
        ]
      : []),
  ]
  return (
    <section className={'sheet activity' + (full ? ' full' : '')} aria-label="Scenario activity">
      <div className="sheet-heading">
        <h2>{full ? 'Scenario timeline' : 'Operational activity'}</h2>
        {!full && (
          <a className="text-link" href="#/activity">
            View all <Icon name="arrow" size={16} />
          </a>
        )}
      </div>
      <ul>
        {entries.map((entry) => (
          <li key={entry.title}>
            <span className="event-icon">
              <Icon name={entry.icon} size={16} />
            </span>
            <div>
              <strong>{entry.title}</strong>
              <span>{entry.detail}</span>
            </div>
            <time dateTime={entry.time}>
              {displayDate(entry.time, full ? 'stamp' : 'clock')} IST
            </time>
          </li>
        ))}
      </ul>
      {full && (
        <p className="footnote">
          These times come from the synthetic snapshot. A dispatch audit log is unavailable in this
          preview.
        </p>
      )}
    </section>
  )
}
