import type { Glyph } from '../components/Icon'

export const pages = {
  overview: { name: 'Overview', icon: 'overview' },
  'relief-queue': { name: 'Relief Queue', icon: 'queue' },
  dispatches: { name: 'Dispatches', icon: 'truck' },
  activity: { name: 'Activity', icon: 'history' },
  'system-status': { name: 'System status', icon: 'pulse' },
} as const satisfies Record<string, { name: string; icon: Glyph }>
export type Page = keyof typeof pages

export function currentPage(hash: string): Page {
  const id = hash.replace(/^#\/?/, '')
  return Object.hasOwn(pages, id) ? (id as Page) : 'overview'
}
