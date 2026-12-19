// The versioned routes are reserved contracts. Only health is mounted in Module 01.
export const routes = {
  health: { method: 'GET', path: '/health' },
  dashboard: { method: 'GET', path: '/v1/dashboard' },
  shelters: { method: 'GET', path: '/v1/shelters' },
  dispatches: { method: 'GET', path: '/v1/dispatches' },
  activity: { method: 'GET', path: '/v1/activity' },
  preview: { method: 'POST', path: '/v1/plans/preview' },
  reserve: { method: 'POST', path: '/v1/dispatches' },
  transition: { method: 'POST', path: '/v1/dispatches/{id}/transition' },
  briefings: { method: 'POST', path: '/v1/briefings' },
} as const
