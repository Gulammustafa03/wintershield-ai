import type { Dispatch, Reservation, Scenario, Transition } from '@wintershield/contracts'
import { defaultPolicy, evidence, gap, shelterId } from './planning.ts'

export type Command =
  { kind: 'reserve'; body: Reservation } | { kind: 'transition'; id: string; body: Transition }

export type DispatchInputs = {
  meta: Scenario['meta']
  stock: Scenario['stock']
  site: Scenario['shelters'][number]
  weather: Scenario['weather'][number] | undefined
}

export type Change = {
  previous: Dispatch | null
  next: Dispatch
  site?: { before: DispatchInputs['site']; after: DispatchInputs['site'] }
  stock?: { before: DispatchInputs['stock']; after: DispatchInputs['stock'] }
  expected?: Reservation['expected']
}

export class DispatchError extends Error {
  readonly code: 'CONFLICT' | 'KEY_CONFLICT' | 'NOT_FOUND'
  constructor(code: DispatchError['code']) {
    super(code)
    this.code = code
  }
}

function conflict(): never {
  throw new DispatchError('CONFLICT')
}

function nextVersion(version: number) {
  if (!Number.isSafeInteger(version + 1)) conflict()
  return version + 1
}

// The coordinator may select any positive amount within the authoritative gap and stock.
// Neither a suggested quantity nor a score supplied by the browser is trusted.
export function reserve(
  input: Reservation,
  state: DispatchInputs,
  id: string,
  actorSub: string,
  now: number,
  maxAgeMs: number,
): Change {
  const { site, stock, meta, weather } = state
  const { qty, expected } = input
  if (
    expected.scenarioVersion !== meta.version ||
    expected.shelterVersion !== site.version ||
    expected.stockVersion !== stock.version ||
    expected.weatherVersion !== weather?.version ||
    shelterId(site) !== input.shelterId ||
    weather.SK !== 'WEATHER#' + input.shelterId ||
    weather.mode !== meta.mode ||
    evidence(weather, undefined, now, { ...defaultPolicy, maxAgeMs }).minC === null ||
    stock.available > stock.initialStock ||
    qty > stock.available ||
    qty > gap(site)
  )
    conflict()

  const timestamp = new Date(now).toISOString()
  return {
    previous: null,
    expected,
    next: {
      id,
      shelterId: input.shelterId,
      qty,
      actorSub,
      status: 'RESERVED',
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    site: {
      before: site,
      after: {
        ...site,
        reserved: site.reserved + qty,
        version: nextVersion(site.version),
        updatedAt: timestamp,
      },
    },
    stock: {
      before: stock,
      after: {
        ...stock,
        available: stock.available - qty,
        version: nextVersion(stock.version),
        updatedAt: timestamp,
      },
    },
  }
}

const allowed: Record<Dispatch['status'], readonly Transition['toStatus'][]> = {
  RESERVED: ['IN_TRANSIT', 'CANCELLED'],
  IN_TRANSIT: ['DELIVERED'],
  CANCELLED: [],
  DELIVERED: [],
}

export function transition(
  input: Transition,
  previous: Dispatch,
  state: DispatchInputs | undefined,
  now: number,
): Change {
  const { toStatus, expectedVersion } = input
  if (previous.version !== expectedVersion || !allowed[previous.status].includes(toStatus))
    conflict()
  const timestamp = new Date(now).toISOString()
  const next = {
    ...previous,
    status: toStatus,
    version: nextVersion(previous.version),
    updatedAt: timestamp,
  }
  if (toStatus === 'IN_TRANSIT') return { previous, next }
  if (!state) conflict()
  const { site, stock } = state
  const qty = previous.qty
  if (shelterId(site) !== previous.shelterId || site.reserved < qty) conflict()
  const updated = {
    ...site,
    reserved: site.reserved - qty,
    delivered: site.delivered + (toStatus === 'DELIVERED' ? qty : 0),
    version: nextVersion(site.version),
    updatedAt: timestamp,
  }
  if (toStatus === 'DELIVERED') return { previous, next, site: { before: site, after: updated } }
  if (stock.available + qty > stock.initialStock) conflict()
  return {
    previous,
    next,
    site: { before: site, after: updated },
    stock: {
      before: stock,
      after: {
        ...stock,
        available: stock.available + qty,
        version: nextVersion(stock.version),
        updatedAt: timestamp,
      },
    },
  }
}
