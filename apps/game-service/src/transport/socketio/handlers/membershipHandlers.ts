/*
 * Author: Malte Janssen - s254294
 */

import { ok, Result } from 'neverthrow'
import { emptyRequestSchema, type EmptyRequest, type MembershipResult, type User } from '@robo-rally/game-events'
import type { GameSocket, SocketContext } from '@/transport/socketio/gameServer'
import { presentAssembly } from '@/transport/socketio/presenters/assemblyPresenter'
import { presentGameState, presentInitialization } from '@/transport/socketio/presenters/gamePresenter'
import { presentLobby } from '@/transport/socketio/presenters/lobbyPresenter'
import type { Seat } from '@/application/game/GameSession'
import { withValidatedRequest } from '@/transport/socketio/requests/withValidatedRequest'
import { assemblyRoom, gameRoomsFor, lobbyRoom } from '@/transport/socketio/rooms'
import { logError } from '@/logger'

function resolveLobbyMembership(context: SocketContext, socket: GameSocket, user: User): MembershipResult {
  const lobbySession = context.membershipRegistry.getCurrentLobby(user.userId)
  if (!lobbySession) throw new Error('Membership references a missing lobby')
  return lobbySession.reattach(user.userId, socket.id).match(() => {
    void socket.join(lobbyRoom(lobbySession.lobbyId))
    return { outcome: 'IN_LOBBY', lobby: presentLobby(lobbySession), user }
  }, (outcome) => ({ outcome }))
}

function resolveAssemblyMembership(context: SocketContext, socket: GameSocket, user: User): MembershipResult {
  const assemblySession = context.membershipRegistry.getCurrentAssembly(user.userId)
  if (!assemblySession) throw new Error('Membership references a missing assembly')
  return assemblySession.attach(user.userId, socket.id).match(() => {
    void socket.join(assemblyRoom(assemblySession.gameId))
    return { outcome: 'IN_ASSEMBLY', assembly: presentAssembly(assemblySession), user }
  }, (outcome) => ({ outcome }))
}

function resolveGameMembership(context: SocketContext, socket: GameSocket, user: User): {
  result: MembershipResult
  announceReconnected: () => void
} {
  const gameSession = context.membershipRegistry.getCurrentGame(user.userId)
  if (!gameSession) throw new Error('Membership references a missing game')
  const rooms = gameRoomsFor(gameSession, user.userId)
  const previousRooms = new Set(socket.rooms)
  void socket.join(rooms)
  const result = gameSession.reattach(user.userId, socket.id)
  const present = Result.fromThrowable(
    (seat: Seat) => presentInitialization(gameSession.game, seat.player, presentGameState(gameSession)),
    (error) => {
      logError('Failed to present the game on reattach', error, { command: 'membership.get', gameId: gameSession.gameId })
      gameSession.abort()
      return 'INTERNAL_ERROR' as const
    },
  )
  return result
    .andThen(({ seat, announceReconnected }) => present(seat)
      .map((initialization) => ({ initialization, announceReconnected })))
    .match(({ initialization, announceReconnected }) => ({
      result: { outcome: 'IN_GAME' as const, initialization, user }, announceReconnected,
    }), (outcome) => {
      for (const room of rooms) if (!previousRooms.has(room)) void socket.leave(room)
      return { result: { outcome }, announceReconnected: () => {} }
    })
}

export function handleGetMembership(
  context: SocketContext,
  socket: GameSocket,
  payload: EmptyRequest,
  acknowledge: (result: MembershipResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'membership.get', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => ok(user),
    run: (user, ack) => {
      const membership = context.membershipRegistry.getActiveMembership(user.userId)
      if (!membership) return ack({ outcome: 'NO_MEMBERSHIP', user })
      if (membership.kind === 'lobby') return ack(resolveLobbyMembership(context, socket, user))
      if (membership.kind === 'assembly') return ack(resolveAssemblyMembership(context, socket, user))
      const { result, announceReconnected } = resolveGameMembership(context, socket, user)
      ack(result)
      announceReconnected()
    },
  })
}

export function handleSocketDisconnect(context: SocketContext, socket: GameSocket): void {
  const { userId } = socket.data.user
  try {
    const lobbySession = context.membershipRegistry.getCurrentLobby(userId)
    if (lobbySession) {
      lobbySession.markDisconnected(userId, socket.id)
      return
    }
    const assemblySession = context.membershipRegistry.getCurrentAssembly(userId)
    if (assemblySession) {
      assemblySession.markDisconnected(userId, socket.id)
      return
    }
    const gameSession = context.membershipRegistry.getCurrentGame(userId)
    const change = gameSession?.markDisconnected(userId, socket.id)
    if (change) {
      for (const removedUserId of change.removedUserIds) context.membershipRegistry.clearActiveMembership(removedUserId)
      change.announce()
    }
  } catch (error) {
    logError('Failed to clean up disconnected socket', error, { userId })
  }
}
