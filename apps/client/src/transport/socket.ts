/*
 * Author: Bence Gattyan - s204773
 */

import type { ClientToServerEvents, ServerToClientEvents } from '@robo-rally/game-events'
import { io, type Socket } from 'socket.io-client'

export const ACKNOWLEDGEMENT_TIMEOUT_MS = 5000

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>

/** A socket that has not connected yet. `fresh` discards the shared connection manager and its session. */
export function createSocket(fresh = false): GameSocket {
  return io({ autoConnect: false, ...(fresh ? { forceNew: true } : {}) })
}
