import { Icon, type Glyph } from '../components/Icon'
import type { Snapshot } from './scenario/snapshot'

const metrics = [
  ['requested', 'Total demand', 'stack'],
  ['available', 'Available', 'stock'],
  ['reserved', 'Reserved', 'reserved'],
  ['delivered', 'Delivered', 'check'],
  ['unmet', 'Projected unmet', 'warning'],
] as const satisfies ReadonlyArray<readonly [keyof Snapshot, string, Glyph]>

export function Metrics({ data }: { data: Snapshot }) {
  return (
    <dl className="metrics sheet" aria-label="Simulated blanket inventory">
      {metrics.map(([key, title, icon]) => (
        <div key={key} className={key}>
          <dt>
            <Icon name={icon} />
            {title}
          </dt>
          <dd>
            <b>{data[key]}</b> <span>blankets</span>
          </dd>
        </div>
      ))}
    </dl>
  )
}
