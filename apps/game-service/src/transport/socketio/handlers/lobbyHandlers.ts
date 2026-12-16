import { err, ok, Result } from 'neverthrow'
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
import { gameRoomsFor, lobbyRoom } from '@/transport/socketio/rooms'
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
      // Seat the owner before registering anything, so a failed room join retains no lobby.
      const lobby = new Lobby(
        name,
        { id: map.id, maxPlayers: map.board.maxPlayers },
        user,
        offeredDesigns(context),
        palette(context),
      )
      const lobbySession = new LobbySession(context.publish, lobby, map)
      lobbySession.attach(user, socket.id)
      void socket.join(lobbyRoom(lobbySession.lobbyId))
      context.membershipRegistry.addLobby(lobbySession)
      context.membershipRegistry.enterMembership(user.userId, { kind: 'lobby', lobbyId: lobbySession.lobbyId })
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
  const gameSession = new GameSession(context.publish, game, context.gameRepository, map.id)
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
      const { gameSession, assignments } = startNewGame(context, lobbySession, connectedMembers)
      for (const { connectionId, user } of assignments) {
        const seated = requireSocket(context.io, connectionId)
        if (seated.isErr()) continue
        void seated.value.leave(lobbyRoom(lobbySession.lobbyId))
        void seated.value.join(gameRoomsFor(gameSession, user.userId))
      }
      context.publish({ kind: 'gameStarted', session: gameSession })
      context.membershipRegistry.replaceLobbyWithGame(lobbySession, gameSession)
      ack({ outcome: 'STARTED', gameId: gameSession.gameId })
    },
  })
}
