import { err, ok } from 'neverthrow'
import {
  emptyRequestSchema, gameRequestSchema,
  type DetachResult, type EmptyRequest, type GameRequest, type ReopenResult, type StartResult, type User,
} from '@robo-rally/game-events'
import { Game, type GameId, type PlayerId } from '@/domain/game/index'
import { AssemblySession } from '@/transport/socketio/AssemblySession'
import { requireSocket } from '@/transport/socketio/connection/socketConnection'
import { assemblyRoom, gameRoomsFor } from '@/transport/socketio/rooms'
import type { GameSocket, SocketContext } from '@/transport/socketio/gameServer'
import { GameSession } from '@/transport/socketio/gameSession/GameSession'
import { presentAssembly } from '@/transport/socketio/presenters/assemblyPresenter'
import { withValidatedRequest } from '@/transport/socketio/utilities/withValidatedRequest'

function resolveReopening(context: SocketContext, user: User, gameId: GameId) {
  const { gameRepository, membershipRegistry, mapCatalog } = context
  return gameRepository.loadGame(gameId)
    .andThen((storedGame) => gameRepository.requireSeat(gameId, user.userId).map(() => storedGame))
    .andThen((storedGame) => {
      const assembly = membershipRegistry.getAssembly(gameId)
      return (assembly
        ? ok(assembly.map)
        : mapCatalog.requireMap(storedGame.mapId).mapErr(() => 'BOARD_UNAVAILABLE' as const))
        .map((map) => ({ user, gameId, assembly, storedGame, map }))
    })
    .mapErr((outcome) => ({ outcome }))
}

function restoredPlayer(game: Game, playerId: PlayerId) {
  const player = game.players.find((candidate) => candidate.id === playerId)
  if (player === undefined) throw new Error(`Restored no player for seat ${playerId}`)
  return player
}

function startStoredGame(context: SocketContext, assembly: AssemblySession): GameSession {
  const { storedGame, map } = assembly
  const connected = assembly.connectedSeats()
    .filter(({ connectionId }) => requireSocket(context.io, connectionId).isOk())
  const game = Game.fromSnapshot({
    id: storedGame.id,
    name: storedGame.name,
    board: map.board,
    snapshot: {
      completedRounds: storedGame.completedRounds,
      players: connected.map(({ seat }) => seat.player),
      energyCubes: storedGame.energyCubes,
    },
  })
  const gameSession = new GameSession(context.publish, game, context.gameRepository, map.id)
  gameSession.attach(connected.map(({ seat, connectionId }) => ({
    user: { userId: seat.userId, username: seat.username },
    player: restoredPlayer(game, seat.player.playerId),
    robotDesignId: seat.robotDesignId,
    colorHex: seat.colorHex,
    connectionId,
  })))
  for (const { seat, connectionId } of connected) {
    const seated = requireSocket(context.io, connectionId)
    if (seated.isErr()) continue
    void seated.value.leave(assemblyRoom(assembly.gameId))
    void seated.value.join(gameRoomsFor(gameSession, seat.userId))
  }
  context.publish({ kind: 'gameStarted', session: gameSession })
  return gameSession
}

export function handleStartGame(
  context: SocketContext,
  socket: GameSocket,
  payload: EmptyRequest,
  acknowledge: (result: StartResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.start', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => {
      const assembly = context.membershipRegistry.getCurrentAssembly(user.userId)
      if (!assembly || assembly.requireActiveSeat(user.userId, socket.id).isErr()) {
        return err({ outcome: 'NOT_A_MEMBER' as const })
      }
      if (assembly.ownerUserId !== user.userId) return err({ outcome: 'NOT_OWNER' as const })
      if (assembly.anyReconnecting()) return err({ outcome: 'MEMBER_RECONNECTING' as const })
      return ok({ assembly })
    },
    run: ({ assembly }, ack) => {
      const gameSession = startStoredGame(context, assembly)
      for (const seat of assembly.absentSeats()) {
        context.gameRepository.markPlayerLeft(assembly.gameId, seat.player.playerId)
      }
      context.membershipRegistry.replaceAssemblyWithGame(assembly, gameSession)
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
    resolve: (user, data) => resolveReopening(context, user, data.gameId),
    run: ({ user, gameId, assembly, storedGame, map }, ack) => {
      const membership = context.membershipRegistry.getActiveMembership(user.userId)
      if (membership && !(membership.kind === 'assembly' && membership.gameId === gameId)) {
        return ack({ outcome: 'ALREADY_HAS_MEMBERSHIP' })
      }
      const reopened = assembly ?? new AssemblySession(context.publish, storedGame, map, user.userId)
      const attached = reopened.attach(user.userId, socket.id)
      if (attached.isErr()) return ack({ outcome: attached.error })
      void socket.join(assemblyRoom(reopened.gameId))
      if (assembly === undefined) context.membershipRegistry.addAssembly(reopened)
      context.membershipRegistry.enterMembership(user.userId, { kind: 'assembly', gameId })
      ack({ outcome: 'ASSEMBLING', assembly: presentAssembly(reopened) })
    },
  })
}
