import { createHash, randomUUID } from 'node:crypto'
import {
  activitySchema,
  routes,
  type Activity,
  type Dispatch,
  type Receipt,
} from '@wintershield/contracts'
import { DispatchError, reserve, transition, type Command } from '../domain/dispatch.ts'
import type { DispatchStore } from '../db/dispatch.ts'

const actions: Record<Dispatch['status'], Activity['action']> = {
  RESERVED: 'RESERVE',
  IN_TRANSIT: 'START_TRANSIT',
  DELIVERED: 'DELIVER',
  CANCELLED: 'CANCEL',
}

export type WriteContext = {
  actorSub: string
  requestId: string
  key: string
  now: () => number
  maxAgeMs: number
}

export function identity(cmd: Command, actorSub: string) {
  const route =
    cmd.kind === 'reserve' ? routes.reserve.path : routes.transition.path.replace('{id}', cmd.id)
  // Strict contract parsing has already normalized field order and excluded extra keys.
  const requestHash = createHash('sha256')
    .update(JSON.stringify([actorSub, 'POST', route, cmd.body]))
    .digest('hex')
  return { route, requestHash }
}

async function prepare(store: DispatchStore, cmd: Command, ctx: WriteContext) {
  if (cmd.kind === 'reserve') {
    const state = await store.inputs(cmd.body.shelterId)
    return reserve(cmd.body, state, randomUUID(), ctx.actorSub, ctx.now(), ctx.maxAgeMs)
  }
  const previous = await store.dispatch(cmd.id)
  if (!previous) throw new DispatchError('NOT_FOUND')
  const state =
    cmd.body.toStatus === 'IN_TRANSIT' ? undefined : await store.inputs(previous.shelterId)
  return transition(cmd.body, previous, state, ctx.now())
}

export async function executeDispatch(store: DispatchStore, cmd: Command, ctx: WriteContext) {
  const { actorSub, key, requestId } = ctx
  const { route, requestHash } = identity(cmd, actorSub)
  async function replay() {
    const saved = await store.receipt(actorSub, key)
    if (!saved) return null
    // TTL cleanup is asynchronous. A retained key always remains bound to its first request.
    if (saved.route !== route || saved.requestHash !== requestHash)
      throw new DispatchError('KEY_CONFLICT')
    return { status: saved.resultStatus, data: saved.result }
  }
  const saved = await replay()
  if (saved) return saved
  try {
    const change = await prepare(store, cmd, ctx)
    const { next, previous } = change
    const event = activitySchema.parse({
      id: randomUUID(),
      at: next.updatedAt,
      actorSub,
      requestId,
      action: actions[next.status],
      dispatchId: next.id,
      shelterId: next.shelterId,
      qty: next.qty,
      beforeStatus: previous?.status ?? null,
      afterStatus: next.status,
    })
    const receipt: Receipt = {
      route,
      requestHash,
      resultId: next.id,
      resultStatus: previous ? 200 : 201,
      result: next,
      expiresAt: Math.floor(Date.parse(next.updatedAt) / 1000) + 86400,
    }
    await store.commit(change, event, key, receipt)
    return { status: receipt.resultStatus, data: next }
  } catch (error) {
    // A competing request may have won while we were reading or the commit response may be lost.
    const committed = await replay()
    if (committed) return committed
    throw error
  }
}
