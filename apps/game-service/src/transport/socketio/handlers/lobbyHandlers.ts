/*
 * Authors:
 * Nathan Dane - s244832
 * Malte Janssen - s254294
 *
 * Other Contributors:
 * Pratha - s261483
 */




import { err, ok, Result } from 'neverthrow'
import { withValidatedRequest } from '@/transport/socketio/requests/withValidatedRequest'
import {
  emptyRequestSchema, lobbyRequestSchema, createLobbyRequestSchema, robotSelectionRequestSchema,
  type EmptyRequest, type LobbyRequest, type CreateLobbyRequest, type RobotSelectionRequest,
  type LobbyListResult, type LobbyJoinResult, type LobbyLeaveResult, type LobbyStartResult, type RobotSelectionResult,
} from '@robo-rally/game-events'
import { startGame } from '@/application/game/createGame'
import { createLobby } from '@/application/lobby/createLobby'
import { requireSocket } from '@/transport/socketio/connection/socketConnection'
import { gameRoomsFor, lobbyRoom } from '@/transport/socketio/rooms'
import type { GameSocket, SocketContext } from '@/transport/socketio/gameServer'
import { presentLobby, presentLobbySummary } from '@/transport/socketio/presenters/lobbyPresenter'

export function leaveLobby(context: SocketContext, socket: GameSocket): Result<void, 'NO_MEMBERSHIP' | 'NOT_A_MEMBER'> {
  const userId = socket.data.user.userId
  if (!context.membershipRegistry.getActiveMembership(userId)) return err('NO_MEMBERSHIP')
  const lobbySession = context.membershipRegistry.getCurrentLobby(userId)
  if (!lobbySession) return err('NOT_A_MEMBER')
  return lobbySession.requireActiveSeat(userId, socket.id).map(() => {
    // Out of the room first, so the roster update does not reach the member who is leaving.
    void socket.leave(lobbyRoom(lobbySession.lobbyId))
    lobbySession.releaseSeat(userId)
  })
}

export function handleListLobbies(
  context: SocketContext,
  socket: GameSocket,
  payload: EmptyRequest,
  acknowledge: (result: LobbyListResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'lobby.list', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => ok(user),
    run: (_user, ack) => {
      ack({
        outcome: 'LOBBIES_FOUND',
        lobbies: context.membershipRegistry.lobbies.map((lobbySession) => presentLobbySummary(lobbySession.lobby, lobbySession.map)),
      })
    },
  })
}

export function handleCreateLobby(
  context: SocketContext,
  socket: GameSocket,
  payload: CreateLobbyRequest,
  acknowledge: (result: LobbyJoinResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'lobby.create', schema: createLobbyRequestSchema, payload, acknowledge,
    resolve: (user, data) => context.mapCatalog.requireOfferedMap(data.mapId)
      .map((map) => ({ user, map, name: data.name }))
      .mapErr(() => ({ outcome: 'INVALID_REQUEST' as const })),
    run: ({ user, map, name }, ack) => {
      const membership = context.membershipRegistry.getActiveMembership(user.userId)
      if (membership) {
        const existingLobbySession = context.membershipRegistry.getCurrentLobby(user.userId)
        return ack(existingLobbySession && existingLobbySession.requireActiveSeat(user.userId, socket.id).isOk()
          ? { outcome: 'LOBBY_JOINED', lobby: presentLobby(existingLobbySession) }
          : { outcome: 'ALREADY_HAS_MEMBERSHIP' })
      }
      const lobbySession = createLobby(context, user, map, name, socket.id)
      void socket.join(lobbyRoom(lobbySession.lobbyId))
      ack({ outcome: 'LOBBY_JOINED', lobby: presentLobby(lobbySession) })
    },
  })
}

export function handleJoinLobby(
  context: SocketContext,
  socket: GameSocket,
  payload: LobbyRequest,
  acknowledge: (result: LobbyJoinResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'lobby.join', schema: lobbyRequestSchema, payload, acknowledge,
    resolve: (user, data) => {
      const lobbySession = context.membershipRegistry.getLobby(data.lobbyId)
      return lobbySession ? ok({ user, lobbySession }) : err({ outcome: 'LOBBY_NOT_FOUND' as const })
    },
    run: ({ user, lobbySession }, ack) => {
      const membership = context.membershipRegistry.getActiveMembership(user.userId)
      if (membership) {
        return ack(membership.kind === 'lobby' && membership.lobbyId === lobbySession.lobbyId
          && lobbySession.requireActiveSeat(user.userId, socket.id).isOk()
          ? { outcome: 'LOBBY_JOINED', lobby: presentLobby(lobbySession) }
          : { outcome: 'ALREADY_HAS_MEMBERSHIP' })
      }
      if (lobbySession.join(user, socket.id).isErr()) return ack({ outcome: 'LOBBY_FULL' })
      void socket.join(lobbyRoom(lobbySession.lobbyId))
      lobbySession.announceLobby()
      context.membershipRegistry.enterMembership(user.userId, { kind: 'lobby', lobbyId: lobbySession.lobbyId })
      ack({ outcome: 'LOBBY_JOINED', lobby: presentLobby(lobbySession) })
    },
  })
}

export function handleSelectRobot(
  context: SocketContext,
  socket: GameSocket,
  payload: RobotSelectionRequest,
  acknowledge: (result: RobotSelectionResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'lobby.selectRobot', schema: robotSelectionRequestSchema, payload, acknowledge,
    resolve: (user, data) => {
      const lobbySession = context.membershipRegistry.getCurrentLobby(user.userId)
      if (!lobbySession || lobbySession.requireActiveSeat(user.userId, socket.id).isErr()) {
        return err({ outcome: 'NOT_A_MEMBER' as const })
      }
      return ok({ user, lobbySession, robotDesignId: data.robotDesignId, colorHex: data.colorHex })
    },
    run: ({ user, lobbySession, robotDesignId, colorHex }, ack) => {
      lobbySession.selectRobot(user.userId, socket.id, robotDesignId, colorHex).match((announce) => {
        ack({ outcome: 'ROBOT_SELECTED', lobby: presentLobby(lobbySession) })
        announce()
      }, (error) => ack(error === 'NOT_OFFERED'
        ? { outcome: 'INVALID_REQUEST' }
        : { outcome: 'COLOUR_TAKEN', lobby: presentLobby(lobbySession) }))
    },
  })
}

export function handleLeaveLobby(
  context: SocketContext,
  socket: GameSocket,
  payload: EmptyRequest,
  acknowledge: (result: LobbyLeaveResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'lobby.leave', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => ok(user),
    run: (_user, ack) => {
      const result = leaveLobby(context, socket)
      ack(result.isOk() || result.error === 'NO_MEMBERSHIP' ? { outcome: 'LEFT' } : { outcome: 'NOT_A_MEMBER' })
    },
  })
}

export function handleStartLobby(
  context: SocketContext,
  socket: GameSocket,
  payload: EmptyRequest,
  acknowledge: (result: LobbyStartResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'lobby.start', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => {
      const refuseOutcomes = (outcome: 'NOT_A_MEMBER' | 'NOT_LOBBY_OWNER' | 'LOBBY_MEMBER_DISCONNECTED') => ({ outcome })
      const lobbySession = context.membershipRegistry.getCurrentLobby(user.userId)
      if (!lobbySession || lobbySession.requireActiveSeat(user.userId, socket.id).isErr()) {
        return err(refuseOutcomes('NOT_A_MEMBER'))
      }
      if (!lobbySession.isOwner(user.userId)) return err(refuseOutcomes('NOT_LOBBY_OWNER'))
      return lobbySession.resolveConnectedMembers()
        .andThen((members) => Result
          .combine(members.map((member) => requireSocket(context.io, member.connectionId).map(() => member)))
          .mapErr(() => 'LOBBY_MEMBER_DISCONNECTED' as const))
        .map((connectedMembers) => ({ lobbySession, connectedMembers }))
        .mapErr(refuseOutcomes)
    },
    run: ({ lobbySession, connectedMembers }, ack) => {
      const gameSession = startGame(context, lobbySession, connectedMembers)
      for (const { connectionId, user } of connectedMembers) {
        requireSocket(context.io, connectionId).andTee((seated) => {
          void seated.leave(lobbyRoom(lobbySession.lobbyId))
          void seated.join(gameRoomsFor(gameSession, user.userId))
        })
      }
      context.publish({ kind: 'gameStarted', session: gameSession })
      ack({ outcome: 'STARTED', gameId: gameSession.gameId })
    },
  })
}
