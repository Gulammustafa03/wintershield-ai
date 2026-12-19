import { healthResponseSchema, routes } from '@wintershield/contracts'

export const apiBase = import.meta.env.VITE_API_URL?.replace(/\/$/, '') ?? ''

export async function checkHealth(signal: AbortSignal) {
  const started = performance.now()
  const response = await fetch(apiBase + routes.health.path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
  })
  if (response.status !== 200) throw new Error('Unexpected HTTP status')
  const { requestId } = healthResponseSchema.parse(await response.json())
  return {
    requestId,
    status: response.status,
    elapsed: Math.round(performance.now() - started),
    checkedAt: new Date(),
    scenario: import.meta.env.DEV && response.headers.get('x-wintershield-scenario') === 'demo-v1',
  }
}
