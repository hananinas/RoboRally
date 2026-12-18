/*
 * Author: Bence Gattyan - s204773
 */

import type { Commands } from './commands.ts'
import type { SessionStore, SessionEvent } from './session.ts'

/** What every action needs: the session store it changes and the commands it sends. */
export type ActionDeps = Readonly<{
  store: SessionStore
  commands: Commands
}>

/** Only one command may await its acknowledgement at a time, and none can be sent while disconnected. */
export function canRun(store: SessionStore): boolean {
  const { connected, busy } = store.state
  return connected && !busy
}

/**
 * What the session does when the service never acknowledges a command. The command may still have taken effect.
 * - `resync`: ask the service where the player is.
 * - `resync-unless-in-game`: the same, but a game that has started has already answered.
 * - `report-timeout`: show the timeout. The command is itself the question, so there is nothing to ask.
 * - `resync-and-report-timeout`: ask where the player is, and show the timeout too.
 */
export type IfUnanswered = 'resync' | 'resync-unless-in-game' | 'report-timeout' | 'resync-and-report-timeout'

function afterNoAnswer(store: SessionStore, policy: IfUnanswered): SessionEvent[] {
  const resync: SessionEvent = { type: 'sync-requested' }
  const timeout: SessionEvent = { type: 'error', error: 'TIMEOUT' }
  switch (policy) {
    case 'resync': return [resync]
    case 'resync-unless-in-game': return store.state.membership.status === 'in-game' ? [] : [resync]
    case 'report-timeout': return [timeout]
    case 'resync-and-report-timeout': return [resync, timeout]
  }
}

/**
 * Runs one command: marks the session busy, then applies the events it answers with, unless the connection was lost
 * meanwhile (which already freed the session, and made the answer stale). Does nothing unless `canRun`.
 * Resolves to whether the answer arrived and was applied.
 */
export async function runCommand(
  store: SessionStore,
  operation: () => Promise<SessionEvent | readonly SessionEvent[] | undefined>,
  ifUnanswered: IfUnanswered = 'resync',
): Promise<boolean> {
  if (!canRun(store)) return false
  store.send({ type: 'command-started' })
  const epoch = store.epoch
  try {
    const answer = await operation()
    if (store.epoch !== epoch) return false
    for (const event of answer === undefined ? [] : 'type' in answer ? [answer] : answer) store.send(event)
    return true
  } catch {
    if (store.epoch === epoch) for (const event of afterNoAnswer(store, ifUnanswered)) store.send(event)
    return false
  } finally {
    if (store.epoch === epoch) store.send({ type: 'command-finished' })
  }
}

/** What follows the server's answer to a request to start a game. */
export function afterStart(store: SessionStore, outcome: string): SessionEvent | undefined {
  if (outcome === 'STARTED' && store.state.membership.status === 'in-game') return undefined
  return outcome === 'STARTED' || outcome === 'NOT_A_MEMBER'
    ? { type: 'sync-requested' } : { type: 'error', error: outcome }
}
