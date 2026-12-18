/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 * Hanan Choudhary Hadayat- s253866
 */

import type { ServerToClientEvents } from '@robo-rally/game-events'
import type { ServerEvent } from '../domain/serverEvent.ts'
import type { GameSocket } from './socket.ts'

// A new wire event does not compile until it is listed here.
const serverEventNames: Record<keyof ServerToClientEvents, true> = {
  'lobby.updated': true,
  'game.started': true,
  'game.assemblyUpdated': true,
  'game.assemblyClosed': true,
  'game.registersChanged': true,
  'game.votesChanged': true,
  'game.playerLeft': true,
  'game.playerConnectionChanged': true,
  'cards.damageChanged': true,
  'cards.dealt': true,
  'program.submitted': true,
  'program.finalized': true,
  'upgrade.used': true,
  'upgrade.bought': true,
  'upgrade.shopChanged': true,
  'upgrade.started': true,
  'upgrade.playerDone': true,
  'program.timerChanged': true,
  'environment.stepResolved': true,
  'robot.actionResolved': true,
  'game.aborted': true,
  'game.adjourned': true,
  'game.won': true,
  'game.decisionsChanged': true,
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Hands every event the server sends to `deliver`, as `{ type, payload, reducedMotion }`.
 * Events that arrive while the socket is not connected are dropped.
 * Returns the function that stops the delivery.
 */
export function subscribeToServerEvents(
  socket: GameSocket,
  deliver: (event: ServerEvent) => void,
  reducedMotion: () => boolean = prefersReducedMotion,
): () => void {
  const listener = (name: string, payload: unknown) => {
    if (!socket.connected || !Object.hasOwn(serverEventNames, name)) return
    // The name and the payload are correlated by `ServerToClientEvents`; only the run time sees both.
    deliver({ type: name, payload, reducedMotion: reducedMotion() } as ServerEvent)
  }
  socket.onAny(listener)
  return () => socket.offAny(listener)
}

export type ConnectionListener = Readonly<{
  /** The socket is connected again; `recovered` says whether the server kept the session's missed events. */
  connected: (recovered: boolean) => void
  disconnected: () => void
  /** A connection attempt was refused or failed, with the reason the server gave. */
  failed: (message: string) => void
}>

/** Reports the socket's connection changes to the listeners given. Returns the function that stops the reports. */
export function subscribeToConnection(socket: GameSocket, listener: Partial<ConnectionListener>): () => void {
  const onConnect = () => listener.connected?.(socket.recovered)
  const onDisconnect = () => listener.disconnected?.()
  const onConnectError = (error: Error) => listener.failed?.(error.message)
  socket.on('connect', onConnect)
  socket.on('disconnect', onDisconnect)
  socket.on('connect_error', onConnectError)
  return () => {
    socket.off('connect', onConnect)
    socket.off('disconnect', onDisconnect)
    socket.off('connect_error', onConnectError)
  }
}
