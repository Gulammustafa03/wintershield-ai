import { once } from 'node:events'
import { createServer } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { errorResponseSchema, healthResponseSchema, routes } from '@wintershield/contracts'
import { handler } from '../src/handler'
import { createLocalApi } from '../src/local'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('health handler', () => {
  it('returns only the service status and Lambda request ID', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const event = {
      rawPath: '/health',
      requestContext: { http: { method: 'GET' } },
      headers: { authorization: 'private' },
      body: 'private',
    }
    const response = await handler(event, { awsRequestId: 'test-request' })
    expect(response.statusCode).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(healthResponseSchema.parse(JSON.parse(response.body))).toEqual({
      data: { status: 'ok', service: 'wintershield' },
      requestId: 'test-request',
    })
    expect(info).toHaveBeenCalledOnce()
    expect(JSON.parse(info.mock.calls[0]?.[0] as string)).toEqual({
      requestId: 'test-request',
      route: 'GET /health',
      status: 200,
      duration: expect.any(Number),
    })
  })

  it.each([
    ...Object.values(routes).filter((route) => route !== routes.health),
    { method: 'POST', path: '/health' },
    { method: 'GET', path: '/private' },
  ])('does not serve $method $path', async ({ method, path }) => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const response = await handler(
      { rawPath: path, requestContext: { http: { method } } },
      { awsRequestId: 'test-request' },
    )
    expect(response.statusCode).toBe(404)
    expect(errorResponseSchema.parse(JSON.parse(response.body))).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route not found.' },
      requestId: 'test-request',
    })
    expect(info.mock.calls[0]?.[0]).not.toContain(path)
  })
})

describe('local HTTP adapter', () => {
  it.each([false, true])('serves real requests with scenarioMode=%s', async (scenarioMode) => {
    const api = createLocalApi({ scenarioMode })
    const server = createServer((req, res) => {
      void api(req, res, () => res.end('web'))
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Missing local port')
      const base = `http://127.0.0.1:${address.port}`
      const health = await fetch(base + '/health?diagnostic=1')
      expect(health.status).toBe(200)
      expect(health.headers.get('content-type')).toContain('application/json')
      expect(health.headers.get('x-wintershield-scenario')).toBe(scenarioMode ? 'demo-v1' : null)
      const first = healthResponseSchema.parse(await health.json())
      const second = healthResponseSchema.parse(await (await fetch(base + '/health')).json())
      expect(first.requestId).not.toBe(second.requestId)
      const missing = await fetch(base + '/v1/dashboard')
      expect(missing.status).toBe(404)
      expect(errorResponseSchema.parse(await missing.json()).error.code).toBe('NOT_FOUND')
      expect(await (await fetch(base)).text()).toBe('web')
    } finally {
      server.close()
      await once(server, 'close')
    }
  })
})
