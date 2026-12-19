import { afterEach, expect, it, vi } from 'vitest'
import { checkHealth } from '../src/lib/health'

afterEach(() => {
  vi.unstubAllGlobals()
})

const health = { data: { status: 'ok', service: 'wintershield' }, requestId: 'abc' }

it('uses a fresh, credential-free health request', async () => {
  const request = vi.fn().mockResolvedValue(Response.json(health))
  vi.stubGlobal('fetch', request)
  const result = await checkHealth(new AbortController().signal)
  expect(request).toHaveBeenCalledWith(
    '/health',
    expect.objectContaining({
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    }),
  )
  expect(result).toMatchObject({ requestId: 'abc', status: 200, scenario: false })
})

it.each([
  [503, health],
  [200, { data: health.data }],
  [200, { ...health, data: { status: 'ok', service: 'another' } }],
  [200, { ...health, internal: 'unexpected' }],
  [200, { requestId: 'abc', error: { message: 'unavailable' } }],
] as const)('rejects invalid health responses (%s, %o)', async (status, body) => {
  vi.stubGlobal('fetch', async () => Response.json(body, { status }))
  await expect(checkHealth(new AbortController().signal)).rejects.toThrow()
})
