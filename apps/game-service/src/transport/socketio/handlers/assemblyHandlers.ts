/*
 * Author: Malte Janssen - s254294
 */

import { err, ok } from 'neverthrow'
import {
  emptyRequestSchema, gameRequestSchema, startRequestSchema,
  type DetachResult, type EmptyRequest, type GameRequest, type ReopenResult, type StartRequest, type StartResult,
} from '@robo-rally/game-events'
import type { AssemblySession, ConnectedAssemblySeat } from '@/application/assembly/AssemblySession'
import { enterAssembly } from '@/application/assembly/enterAssembly'
import { restartStoredGame } from '@/application/game/createGame'
import { requireSocket } from '@/transport/socketio/connection/socketConnection'
import { assemblyRoom, gameRoomsFor } from '@/transport/socketio/rooms'
import type { GameSocket, SocketContext } from '@/transport/socketio/gameServer'
import { presentAssembly } from '@/transport/socketio/presenters/assemblyPresenter'
import { withValidatedRequest } from '@/transport/socketio/requests/withValidatedRequest'

function startStoredGame(context: SocketContext, assembly: AssemblySession, connected: readonly ConnectedAssemblySeat[]): void {
  const gameSession = restartStoredGame(context, assembly, connected)
  for (const { seat, connectionId } of connected) {
    requireSocket(context.io, connectionId).andTee((seated) => {
      void seated.leave(assemblyRoom(assembly.gameId))
      void seated.join(gameRoomsFor(gameSession, seat.userId))
    })
  }
  context.publish({ kind: 'gameStarted', session: gameSession })
}

export function handleStartGame(
  context: SocketContext,
  socket: GameSocket,
  payload: StartRequest,
  acknowledge: (result: StartResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.start', schema: startRequestSchema, payload, acknowledge,
    resolve: (user, { absentUserIds = [] }) => {
      const assembly = context.membershipRegistry.getCurrentAssembly(user.userId)
      if (!assembly || assembly.requireActiveSeat(user.userId, socket.id).isErr()) {
        return err({ outcome: 'NOT_A_MEMBER' as const })
      }
      if (assembly.ownerUserId !== user.userId) return err({ outcome: 'NOT_OWNER' as const })
      const seats = assembly.resolveStartSeats(absentUserIds)
      if (seats.isErr()) return err({ outcome: seats.error })
      if (seats.value.some(({ connectionId }) => requireSocket(context.io, connectionId).isErr())) {
        return err({ outcome: 'ROSTER_CHANGED' as const })
      }
      return ok({ assembly, connected: seats.value })
    },
    run: ({ assembly, connected }, ack) => {
      startStoredGame(context, assembly, connected)
      ack({ outcome: 'STARTED' })
    },
  })
}

export function handleDetachGame(
  context: SocketContext,
  socket: GameSocket,
  payload: EmptyRequest,
  acknowledge: (result: DetachResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.detach', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => {
      const assembly = context.membershipRegistry.getCurrentAssembly(user.userId)
      if (!assembly) return err({ outcome: 'NOT_A_MEMBER' as const })
      return assembly.detach(user.userId, socket.id).map(() => ({ assembly, user })).mapErr((outcome) => ({ outcome }))
    },
    run: ({ assembly, user }, ack) => {
      void socket.leave(assemblyRoom(assembly.gameId))
      context.membershipRegistry.clearActiveMembership(user.userId)
      if (assembly.isUnattended()) context.membershipRegistry.removeAssembly(assembly.gameId)
      ack({ outcome: 'DETACHED' })
    },
  })
}

export function handleReopenGame(
  context: SocketContext,
  socket: GameSocket,
  payload: GameRequest,
  acknowledge: (result: ReopenResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.reopen', schema: gameRequestSchema, payload, acknowledge,
    resolve: (user, data) => ok({ user, gameId: data.gameId }),
    run: ({ user, gameId }, ack) => {
      enterAssembly(context, user, gameId, socket.id).match((assembly) => {
        void socket.join(assemblyRoom(assembly.gameId))
        ack({ outcome: 'ASSEMBLING', assembly: presentAssembly(assembly) })
      }, (outcome) => ack({ outcome }))
    },
  })
}
