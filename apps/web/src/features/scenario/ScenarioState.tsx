import { Icon } from '../../components/Icon'

export function ScenarioState({
  state,
  retry,
}: {
  state: 'loading' | 'error' | 'unavailable'
  retry: () => void
}) {
  if (state === 'loading')
    return (
      <div role="status" className="loading">
        <h1>Loading scenario…</h1>
        <div />
        <div />
      </div>
    )
  const failed = state === 'error'
  return (
    <section className="sheet empty" role={failed ? 'alert' : 'status'}>
      <Icon name={failed ? 'warning' : 'lock'} size={32} />
      <h1>{failed ? 'Scenario unavailable' : 'Workspace unavailable'}</h1>
      <p>
        {failed
          ? 'The demo data could not be loaded or validated. Check the connection and try again.'
          : 'Coordinator access is not connected. This build excludes the simulated workspace.'}
      </p>
      {failed && (
        <button className="primary" onClick={retry}>
          Try again
        </button>
      )}
      <a className="text-link" href="#/system-status">
        Open system status <Icon name="arrow" />
      </a>
    </section>
  )
}
