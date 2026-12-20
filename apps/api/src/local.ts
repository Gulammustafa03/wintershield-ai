import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { demoScenarioSchema, routes } from '@wintershield/contracts'
import { createHandler } from './handler.ts'

// Mounted by the Vite dev server only. No fixture or dev controls enter the Lambda bundle.
export function createLocalApi({ scenarioMode }: { scenarioMode: boolean }) {
  const handler = createHandler()
  const scenario = scenarioMode
    ? demoScenarioSchema.parse(
        JSON.parse(
          readFileSync(new URL('../../../fixtures/demo-v1.json', import.meta.url), 'utf8'),
        ),
      )
    : null

  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const rawPath = req.url?.split('?')[0] ?? ''
    if (rawPath !== routes.health.path && rawPath !== '/v1' && !rawPath.startsWith('/v1/')) {
      next()
      return
    }
    const result = await handler(
      { rawPath, requestContext: { http: { method: req.method ?? '' } } },
      { awsRequestId: randomUUID() },
    )
    if (scenario && result.statusCode === 200) {
      res.setHeader('x-wintershield-scenario', scenario.meta.PK.slice('SCENARIO#'.length))
    }
    res.writeHead(result.statusCode, result.headers)
    res.end(result.body)
  }
}
