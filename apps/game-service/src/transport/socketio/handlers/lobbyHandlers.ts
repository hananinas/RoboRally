import { err, ok, type Result } from 'neverthrow'
import { Lobby, type Designs, type Palette } from '@/domain/lobby/Lobby'
import { withValidatedRequest } from '@/transport/socketio/utilities/withValidatedRequest'
import { randomUUID } from 'node:crypto'
import { Game } from '@/domain/game/Game'
import { initialGame } from '@/domain/game/initialGame'
import {
  emptyRequestSchema, lobbyRequestSchema, createLobbyRequestSchema, robotSelectionRequestSchema,
  type EmptyRequest, type LobbyRequest, type CreateLobbyRequest, type RobotSelectionRequest,
  type LobbyListResult, type LobbyJoinResult, type LobbyLeaveResult, type LobbyStartResult, type RobotSelectionResult,
} from '@robo-rally/game-events'
import { GameSession } from '@/transport/socketio/gameSession/GameSession'
import { requireSocket } from '@/transport/socketio/connection/socketConnection'
import type { GameSocket, SocketContext } from '@/transport/socketio/gameServer'
import { LobbySession, type ConnectedLobbyMember } from '@/transport/socketio/LobbySession'
import { presentLobby, presentLobbySummary } from '@/transport/socketio/presenters/lobbyPresenter'

function palette(context: SocketContext): Palette {
  const [first, ...rest] = context.colorRepository.loadOffered().map((color) => color.hex)
  if (first === undefined) throw new Error('No colour is offered, so nobody can be seated')
  return [first, ...rest]
}

function offeredDesigns(context: SocketContext): Designs {
  const [first, ...rest] = context.robotDesignRepository.loadAll().filter((design) => !design.retired).map((design) => design.id)
  if (first === undefined) throw new Error('No robot design is offered, so nobody can be seated')
  return [first, ...rest]
}

export function leaveLobby(context: SocketContext, socket: GameSocket): Result<void, 'NO_MEMBERSHIP' | 'NOT_A_MEMBER'> {
  const userId = socket.data.user.userId
  if (!context.membershipRegistry.getActiveMembership(userId)) return err('NO_MEMBERSHIP')
  const lobbySession = context.membershipRegistry.getCurrentLobby(userId)
  if (!lobbySession) return err('NOT_A_MEMBER')
  return lobbySession.requireActiveSeat(userId, socket.id).map(() => {
    // Out of the room first, so the roster update does not reach the member who is leaving.
    void socket.leave(lobbySession.room)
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
      // Seat the owner before registering anything, so a failed room join retains no lobby.
      const lobby = new Lobby(
        name,
        { id: map.id, maxPlayers: map.board.maxPlayers },
        user,
        offeredDesigns(context),
        palette(context),
      )
      const lobbySession = new LobbySession(context.io, lobby, map)
      lobbySession.attach(user, socket.id)
      void socket.join(lobbySession.room)
      context.membershipRegistry.addLobby(lobbySession)
      context.membershipRegistry.enterMembership(user.userId, { kind: 'lobby', lobbyId: lobbySession.lobby.lobbyId })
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
        return ack(membership.kind === 'lobby' && membership.lobbyId === lobbySession.lobby.lobbyId
          && lobbySession.requireActiveSeat(user.userId, socket.id).isOk()
          ? { outcome: 'LOBBY_JOINED', lobby: presentLobby(lobbySession) }
          : { outcome: 'ALREADY_HAS_MEMBERSHIP' })
      }
      if (lobbySession.join(user, socket.id).isErr()) return ack({ outcome: 'LOBBY_FULL' })
      void socket.join(lobbySession.room)
      lobbySession.announceLobby()
      context.membershipRegistry.enterMembership(user.userId, { kind: 'lobby', lobbyId: lobbySession.lobby.lobbyId })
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
      if (lobbySession.lobby.selectRobot(user.userId, robotDesignId) === 'NOT_OFFERED') {
        return ack({ outcome: 'INVALID_REQUEST' })
      }
      if (colorHex !== undefined) {
        const selectColorResult = lobbySession.lobby.selectColor(user.userId, colorHex)
        if (selectColorResult === 'TAKEN') {
          const lobby = presentLobby(lobbySession)
          return ack({ outcome: 'COLOUR_TAKEN', lobby })
        }
      }
      const lobby = presentLobby(lobbySession)
      ack({ outcome: 'ROBOT_SELECTED', lobby })
      socket.to(lobbySession.room).emit('lobby.updated', { lobby })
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

function startNewGame(context: SocketContext, lobbySession: LobbySession, connectedMembers: ConnectedLobbyMember[]) {
  const { lobby, map } = lobbySession
  const game = Game.fromSnapshot({
    id: randomUUID(),
    name: lobby.name,
    board: map.board,
    snapshot: initialGame(map.board, connectedMembers.length),
  })
  const players = game.players
  if (players.length !== connectedMembers.length) {
    throw new Error('The new game seated a different number of players than the lobby holds')
  }
  const assignments = connectedMembers.map(({ user, robotDesignId, colorHex, connectionId }, index) => ({
    user, player: players[index]!, robotDesignId, colorHex, connectionId,
  }))
  const gameSession = new GameSession(context.io, game, context.gameRepository, map.id)
  gameSession.attach(assignments)
  return { gameSession, assignments }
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
      const lobbySession = context.membershipRegistry.getCurrentLobby(user.userId)
      if (!lobbySession || lobbySession.requireActiveSeat(user.userId, socket.id).isErr()) {
        return err({ outcome: 'NOT_A_MEMBER' as const })
      }
      if (lobbySession.lobby.ownerUserId !== user.userId) return err({ outcome: 'NOT_LOBBY_OWNER' as const })
      const connectedResult = lobbySession.resolveConnectedMembers()
      if (connectedResult.isErr()) return err({ outcome: connectedResult.error })
      return ok({ lobbySession, connectedMembers: connectedResult.value })
    },
    run: ({ lobbySession, connectedMembers }, ack) => {
      const { gameSession, assignments } = startNewGame(context, lobbySession, connectedMembers)
      for (const { connectionId, user } of assignments) {
        const seated = requireSocket(context.io, connectionId)
        if (seated.isErr()) continue
        void seated.value.leave(lobbySession.room)
        void seated.value.join(gameSession.roomsFor(user.userId))
      }
      gameSession.announceStarted()
      context.membershipRegistry.replaceLobbyWithGame(lobbySession, gameSession)
      ack({ outcome: 'STARTED', gameId: gameSession.game.id })
    },
  })
}
