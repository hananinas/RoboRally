import { readSessionCookie } from '@/auth/sessionCookie'
import type { SessionStore } from '@/auth/sessionStore'
import type { GameSocket, SocketContext } from '@/transport/socketio/gameServer'
import type { MembershipRegistry } from '@/membership/MembershipRegistry'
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

export function userRoom(userId: string): string {
  return `user:${userId}`
}

export function recoveryError(registry: MembershipRegistry, userId: string, socketId: string, rooms: Iterable<string>) {
  const gameSession = registry.getCurrentGame(userId)
  if (gameSession?.heldByAnotherConnection(userId, socketId)) return 'USER_ALREADY_IN_GAME'
  const expectedRooms = new Set([socketId, userRoom(userId), ...(gameSession?.roomsFor(userId) ?? [])])
  if ([...rooms].some((room) => !expectedRooms.has(room))) return 'SOCKET_SESSION_EXPIRED'
  return undefined
}

export function validateSocketSession(context: SocketContext, socket: GameSocket, next: (error?: Error) => void): void {
  const error = socket.recovered && recoveryError(context.membershipRegistry, socket.data.user.userId, socket.id, socket.rooms)
  next(error ? new Error(error) : undefined)
}

export function recoverSocketSession(context: SocketContext, socket: GameSocket): void {
  void socket.join(userRoom(socket.data.user.userId))
  const gameSession = context.membershipRegistry.getCurrentGame(socket.data.user.userId)
  if (!gameSession) return
  try {
    gameSession.reconnectIfRecovered(socket)
  } catch (error) {
    logError('Failed to recover socket session', error, {
      userId: socket.data.user.userId, gameId: gameSession.game.id,
    })
  }
}
