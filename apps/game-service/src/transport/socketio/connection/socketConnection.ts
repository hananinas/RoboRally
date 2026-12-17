/*
 * Author: Malte Janssen - s254294
 *
 * Other Contributors:
 * Eirik Sigurstein - s242338
 */

import { err, ok, type Result } from 'neverthrow'
import { readSessionCookie } from '@/transport/sessionCookie'
import type { SessionStore } from '@/application/auth/sessionStore'
import type { GameSocket, GameSocketServer, SocketContext } from '@/transport/socketio/gameServer'
import type { MembershipRegistry } from '@/application/MembershipRegistry'
import { gameRoomsFor, userRoom } from '@/transport/socketio/rooms'
import { logError } from '@/logger'

export function authenticateSocket(sessionStore: SessionStore, socket: GameSocket, next: (error?: Error) => void): void {
  const { sessionId, session: authSession } = readSessionCookie(socket.handshake.headers.cookie, sessionStore)
  if (!sessionId || !authSession) {
    next(new Error('UNAUTHENTICATED'))
    return
  }
  if (socket.recovered && socket.data.authSession?.sub !== authSession.sub) {
    next(new Error('SESSION_MISMATCH'))
    return
  }
  socket.data.sessionId = sessionId
  socket.data.authSession = authSession
  socket.data.user = { userId: authSession.sub, username: authSession.username }
  next()
}

export function rejectExpiredSession(sessionStore: SessionStore, socket: GameSocket, next: (error?: Error) => void): void {
  if (sessionStore.get(socket.data.sessionId)) {
    next()
    return
  }
  socket.disconnect(true)
  next(new Error('UNAUTHENTICATED'))
}

/** The open connection with this id. */
export function requireSocket(io: GameSocketServer, connectionId: string): Result<GameSocket, 'NOT_CONNECTED'> {
  const socket = io.sockets.sockets.get(connectionId)
  return socket?.connected ? ok(socket) : err('NOT_CONNECTED')
}

export function recoveryError(registry: MembershipRegistry, userId: string, socketId: string, rooms: Iterable<string>) {
  const gameSession = registry.getCurrentGame(userId)
  if (gameSession?.heldByAnotherConnection(userId, socketId)) return 'USER_ALREADY_IN_GAME'
  const expectedRooms = new Set([socketId, userRoom(userId), ...(gameSession ? gameRoomsFor(gameSession, userId) : [])])
  if ([...rooms].some((room) => !expectedRooms.has(room))) return 'SOCKET_SESSION_EXPIRED'
  return undefined
}

export function validateSocketSession(context: SocketContext, socket: GameSocket, next: (error?: Error) => void): void {
  const error = socket.recovered && recoveryError(context.membershipRegistry, socket.data.user.userId, socket.id, socket.rooms)
  next(error ? new Error(error) : undefined)
}

export function recoverSocketSession(context: SocketContext, socket: GameSocket): void {
  void socket.join(userRoom(socket.data.user.userId))
  if (!socket.recovered) return
  const gameSession = context.membershipRegistry.getCurrentGame(socket.data.user.userId)
  if (!gameSession) return
  try {
    gameSession.reconnect(socket.data.user.userId, socket.id)
  } catch (error) {
    logError('Failed to recover socket session', error, {
      userId: socket.data.user.userId, gameId: gameSession.gameId,
    })
  }
}
