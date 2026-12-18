/*
 * Author: Eirik Sigurstein - s242338
 */

import { ok } from 'neverthrow'
import { emptyRequestSchema, type ClockResult, type EmptyRequest } from '@robo-rally/game-events'
import type { Socket } from '@/transport/socketio/socketGateway'
import { withValidatedRequest } from '@/transport/socketio/requests/withValidatedRequest'

export function handleClockGet(
  socket: Socket,
  payload: EmptyRequest,
  acknowledge: (result: ClockResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'clock.get', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => ok(user),
    run: (_user, ack) => {
      ack({ outcome: 'CLOCK', serverTime: Date.now() })
    },
  })
}
