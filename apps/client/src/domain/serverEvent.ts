/*
 * Author: Bence Gattyan - s204773
 */

import type { ServerToClientEvents } from '@robo-rally/game-events'

/**
 * An event received from the server. Its `type` is the wire name and its `payload` is exactly what the
 * server sent. `reducedMotion` is the viewer's setting when the event arrived, stamped by the transport.
 */
export type ServerEvent<Name extends keyof ServerToClientEvents = keyof ServerToClientEvents> = {
  [E in Name]: Readonly<{
    type: E
    payload: Parameters<ServerToClientEvents[E]>[0]
    reducedMotion?: boolean
  }>
}[Name]
