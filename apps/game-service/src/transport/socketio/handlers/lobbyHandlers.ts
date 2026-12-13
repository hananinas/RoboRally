import { err, ok, type Result } from 'neverthrow'
import { Lobby, type Designs, type Palette } from '@/domain/lobby/Lobby'
import { withValidatedRequest } from '@/transport/socketio/utilities/withValidatedRequest'
import { createGame } from '@/domain/game/GameFactory'
import {
  emptyRequestSchema, lobbyRequestSchema, createLobbyRequestSchema, robotSelectionRequestSchema,
  type EmptyRequest, type LobbyRequest, type CreateLobbyRequest, type RobotSelectionRequest,
  type LobbyListResult, type LobbyJoinResult, type LobbyLeaveResult, type LobbyStartResult, type RobotSelectionResult,
} from '@robo-rally/game-events'
import { GameSession } from '@/transport/socketio/gameSession/GameSession'
import type { GameSocket, SocketContext } from '@/transport/socketio/gameServer'
import { LobbySession, type ConnectedLobbyMember } from '@/transport/socketio/LobbySession'
import { presentInitialization } from '@/transport/socketio/presenters/gamePresenter'
import { presentLobby, presentLobbySummary } from '@/transport/socketio/presenters/lobbyPresenter'
import { logError } from '@/logger'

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
  return lobbySession.isMember(socket).map(() => {
    lobbySession.leave(socket)
    dropMembership(context, lobbySession, userId)
  })
}

/** Runs on the reconnect-grace timer: an escaping throw there would take the process down. */
export function releaseExpiredSeat(context: SocketContext, lobbySession: LobbySession, userId: string): void {
  try {
    if (context.membershipRegistry.getCurrentLobby(userId) !== lobbySession) return
    lobbySession.releaseSeat(userId)
    dropMembership(context, lobbySession, userId)
  } catch (error) {
    logError('Failed to release expired lobby seat', error, { userId })
  }
}

function dropMembership(context: SocketContext, lobbySession: LobbySession, userId: string): void {
  context.membershipRegistry.clearActiveMembership(userId)
  if (lobbySession.lobby.size === 0) context.membershipRegistry.removeLobby(lobbySession.lobby.lobbyId)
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
        return ack(existingLobbySession && existingLobbySession.isMember(socket).isOk()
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
      lobbySession.attach(socket)
      context.membershipRegistry.addLobby(lobbySession)
      context.membershipRegistry.setActiveMembership(user.userId, { kind: 'lobby', lobbyId: lobbySession.lobby.lobbyId })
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
          && lobbySession.isMember(socket).isOk()
          ? { outcome: 'LOBBY_JOINED', lobby: presentLobby(lobbySession) }
          : { outcome: 'ALREADY_HAS_MEMBERSHIP' })
      }
      if (lobbySession.join(socket).isErr()) return ack({ outcome: 'LOBBY_FULL' })
      context.membershipRegistry.setActiveMembership(user.userId, { kind: 'lobby', lobbyId: lobbySession.lobby.lobbyId })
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
      if (!lobbySession || lobbySession.isMember(socket).isErr()) return err({ outcome: 'NOT_A_MEMBER' as const })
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

function startGame(context: SocketContext, lobbySession: LobbySession, connectedMembers: ConnectedLobbyMember[]) {
  const { lobby, map } = lobbySession
  const game = createGame(map.board, lobby.name)
  const seats = connectedMembers.map(({ user, robotDesignId, colorHex, socket }) => {
    const player = game.addPlayer()
    if (player.isErr()) throw new Error(player.error)
    return { socket, assignment: { user, player: player.value, robotDesignId, colorHex, connectionId: socket.id } }
  })
  const gameSession = new GameSession(context.io, game, context.gameRepository, map.id)
  gameSession.addSeats(seats.map(({ assignment }) => assignment))
  const state = gameSession.publicState()
  const seatedMembers = seats.map(({ socket, assignment }) => ({
    user: assignment.user,
    player: assignment.player,
    socket,
    initialization: presentInitialization(game, assignment.player, state),
  }))
  for (const seatedMember of seatedMembers) {
    for (const room of [gameSession.publicRoom, gameSession.playerRoom(seatedMember.player.id)]) {
      void seatedMember.socket.join(room)
    }
  }
  return { gameSession, seatedMembers }
}

export function handleStartLobby(
  context: SocketContext,
  socket: GameSocket,
  payload: EmptyRequest,
  acknowledge: (result: LobbyStartResult) => void,
): void {
  const { io } = context
  withValidatedRequest({
    socket, command: 'lobby.start', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => {
      const lobbySession = context.membershipRegistry.getCurrentLobby(user.userId)
      if (!lobbySession || lobbySession.isMember(socket).isErr()) return err({ outcome: 'NOT_A_MEMBER' as const })
      if (lobbySession.lobby.ownerUserId !== user.userId) return err({ outcome: 'NOT_LOBBY_OWNER' as const })
      const connectedResult = lobbySession.resolveConnectedMembers()
      if (connectedResult.isErr()) return err({ outcome: connectedResult.error })
      return ok({ lobbySession, connectedMembers: connectedResult.value })
    },
    run: ({ lobbySession, connectedMembers }, ack) => {
      const { lobby } = lobbySession
      const { gameSession, seatedMembers } = startGame(context, lobbySession, connectedMembers)
      for (const seatedMember of seatedMembers) lobbySession.leaveRoom(seatedMember.socket)
      context.membershipRegistry.promoteLobbyToGame(lobbySession, gameSession, seatedMembers.map((seatedMember) => seatedMember.user.userId))
      for (const seatedMember of seatedMembers) {
        io.to(gameSession.playerRoom(seatedMember.player.id)).emit('game.started', {
          lobbyId: lobby.lobbyId, initialization: seatedMember.initialization,
        })
      }
      ack({ outcome: 'STARTED', gameId: gameSession.game.id })
    },
  })
}
