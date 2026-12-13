import { ok } from 'neverthrow'
import { emptyRequestSchema, type EmptyRequest, type MembershipResult, type User } from '@robo-rally/game-events'
import type { GameSocket, SocketContext } from '@/transport/socketio/gameServer'
import { releaseExpiredSeat } from '@/transport/socketio/handlers/lobbyHandlers'
import { presentAssembly } from '@/transport/socketio/presenters/assemblyPresenter'
import { presentLobby } from '@/transport/socketio/presenters/lobbyPresenter'
import { withValidatedRequest } from '@/transport/socketio/utilities/withValidatedRequest'
import { logError } from '@/logger'

function resolveLobbyMembership(context: SocketContext, socket: GameSocket, user: User): MembershipResult {
  const lobbySession = context.membershipRegistry.getCurrentLobby(user.userId)
  if (!lobbySession) throw new Error('Membership references a missing lobby')
  const result = lobbySession.reattach(socket)
  return result.isErr()
    ? { outcome: result.error }
    : { outcome: 'IN_LOBBY', lobby: presentLobby(lobbySession), user }
}

function resolveAssemblyMembership(context: SocketContext, socket: GameSocket, user: User): MembershipResult {
  const assemblySession = context.membershipRegistry.getCurrentAssembly(user.userId)
  if (!assemblySession) throw new Error('Membership references a missing assembly')
  const result = assemblySession.attach(socket)
  return result.isErr()
    ? { outcome: result.error }
    : { outcome: 'IN_ASSEMBLY', assembly: presentAssembly(assemblySession), user }
}

function resolveGameMembership(context: SocketContext, socket: GameSocket, user: User): {
  result: MembershipResult
  announceReconnected: () => void
} {
  const gameSession = context.membershipRegistry.getCurrentGame(user.userId)
  if (!gameSession) throw new Error('Membership references a missing game')
  const result = gameSession.reattach(socket)
  if (result.isErr()) return { result: { outcome: result.error }, announceReconnected: () => {} }
  const { initialization, announceReconnected } = result.value
  return { result: { outcome: 'IN_GAME', initialization, user }, announceReconnected }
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
      lobbySession.markDisconnected(socket, () => releaseExpiredSeat(context, lobbySession, userId))
      return
    }
    const assemblySession = context.membershipRegistry.getCurrentAssembly(userId)
    if (assemblySession) {
      assemblySession.markDisconnected(socket)
      return
    }
    const gameSession = context.membershipRegistry.getCurrentGame(userId)
    const change = gameSession?.markDisconnected(socket)
    if (change) {
      for (const removedUserId of change.removedUserIds) context.membershipRegistry.clearActiveMembership(removedUserId)
      change.announce()
    }
  } catch (error) {
    logError('Failed to clean up disconnected socket', error, { userId })
  }
}
