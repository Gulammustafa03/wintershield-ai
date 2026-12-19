import { demoScenarioSchema } from '@wintershield/contracts'
import fixtureUrl from '../../../../../fixtures/demo-v1.json?url&no-inline'
import { snapshot } from './snapshot'

export async function loadDemo(signal: AbortSignal) {
  const response = await fetch(fixtureUrl, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    credentials: 'omit',
    redirect: 'error',
  })
  if (!response.ok) throw new Error('Cannot load scenario')
  return snapshot(demoScenarioSchema.parse(await response.json()))
}
