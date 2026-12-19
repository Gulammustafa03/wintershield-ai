const paths = {
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  queue: 'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1',
  truck:
    'M3 17H2V5h12v12H8m6-9h4l4 5v4h-2m-6 0h2m-8 1a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0Zm12 0a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0Z',
  history: 'M3 11a9 9 0 1 1 2.4 7M3 5v6h6m3-4v5l3 2',
  pulse: 'M2 12h5l3-8 4 16 3-8h5',
  panel: 'M3 4h18v16H3zM9 4v16',
  menu: 'M3 5h18M3 12h18M3 19h18',
  x: 'm6 6 12 12M6 18 18 6',
  calendar:
    'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4M17 3v4M3 10h18',
  pin: 'M19.5 10C19.5 15.5 12 22 12 22S4.5 15.5 4.5 10a7.5 7.5 0 1 1 15 0ZM15 10a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
  flask: 'M9 2h6m-5 0v7l-6 10a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3L14 9V2M8 14h8',
  stack: 'm2 7 10-5 10 5-10 5zm0 5 10 5 10-5M2 17l10 5 10-5',
  stock: 'm3 7 9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  reserved: 'M6 3h12v18l-6-4-6 4Z',
  check: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-15 0 3 3 7-7',
  warning: 'M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3ZM12 9v5m0 3v.1',
  temperature:
    'M15 14V5a3 3 0 0 0-6 0v9a5 5 0 1 0 6 0Zm-3-4v8m-1-1a1 1 0 1 0 2 0 1 1 0 1 0-2 0ZM18 6h2m-2 4h1',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  next: 'm9 6 6 6-6 6',
  sort: 'M4 5h12M4 10h8M4 15h5m8-5v10m-4-4 4 4 4-4',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6m0-10v.2',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2 5.5 5 5',
  cloud:
    'M7 19H6a4 4 0 1 1 1-7.9 6 6 0 0 1 11.6.9 3.5 3.5 0 1 1 0 7H7ZM7 3.5a4 4 0 0 0 4 3A4.5 4.5 0 0 1 3 9a4.5 4.5 0 0 1 4-5.5Z',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  target: 'M21 12a9 9 0 1 1-9-9v9ZM16 2a8 8 0 0 1 6 6h-6Z',
  document: 'M6 4h12a2 2 0 0 1 2 2v15H4V6a2 2 0 0 1 2-2Zm3-2h6v4H9Zm-1 9h8m-8 5h5',
}
export type Glyph = keyof typeof paths
export function Icon({ name, size = 18 }: { name: Glyph; size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} className="icon">
      <path d={paths[name]} />
    </svg>
  )
}
