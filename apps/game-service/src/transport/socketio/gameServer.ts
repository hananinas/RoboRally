import { handleListLobbies, handleCreateLobby, handleJoinLobby, handleSelectRobot, handleLeaveLobby, handleStartLobby } from '@/transport/socketio/handlers/lobbyHandlers'
import { handleGetMembership, handleSocketDisconnect } from '@/transport/socketio/handlers/membershipHandlers'
import { handleSubmitDecisions, handleLeaveGame, handleSubmitProgram, handleUpdateRegisters, handleUpgradeDone, handleBuyUpgrade, handleUseUpgrade, handleVote } from '@/transport/socketio/handlers/gameHandlers'
import { handleClockGet } from '@/transport/socketio/handlers/clockHandlers'
import { authenticateSocket, rejectExpiredSession, validateSocketSession, recoverSocketSession } from '@/transport/socketio/connection/socketConnection'
import { MembershipRegistry } from '@/membership/MembershipRegistry'
import type { Server as HttpServer } from 'node:http'
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  User,
} from '@robo-rally/game-events'
import { Server, type Socket } from 'socket.io'
import type { Session, SessionStore } from '@/auth/sessionStore'
import type { GameRepository } from '@/infra/GameRepository'
import type { ColorRepository } from '@/infra/ColorRepository'
import type { RobotRepository } from '@/infra/RobotRepository'
import type { MapCatalog } from '@/maps/MapCatalog'
import { createAuthGatedAdapter } from '@/transport/socketio/connection/authGatedAdapter'

export type GameSocketData = { user: User; authSession: Session; sessionId: string }

export type GameSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  {},
  GameSocketData
>

export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, {}, GameSocketData>

export type SocketContext = {
  io: GameSocketServer
  registry: MembershipRegistry
  repository: GameRepository
  catalog: MapCatalog
  colors: ColorRepository
  robots: RobotRepository
}

export function createGameSocketServer(
  httpServer: HttpServer,
  sessionStore: SessionStore,
  repository: GameRepository,
  catalog: MapCatalog,
  colors: ColorRepository,
  robots: RobotRepository,
): GameSocketServer {
  const registry = new MembershipRegistry()
  const io = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    {},
    GameSocketData
  >(httpServer, {
    connectionStateRecovery: { skipMiddlewares: false },
    pingInterval: 1000,
    pingTimeout: 1000,
    adapter: createAuthGatedAdapter(sessionStore, registry),
  })
  const context: SocketContext = { io, registry, repository, catalog, colors, robots }
  httpServer.once('close', () => { for (const ctx of context.registry.games) ctx.actionScheduler.stop() })

  io.use((socket, next) => authenticateSocket(sessionStore, socket, next))

  io.use((socket, next) => validateSocketSession(context, socket, next))

  io.on('connection', (socket) => {
    socket.use((_event, next) => rejectExpiredSession(sessionStore, socket, next))

    recoverSocketSession(context, socket)

    socket.on('clock.get', (payload, ack) => handleClockGet(socket, payload, ack))

    socket.on('lobby.list', (payload, ack) => handleListLobbies(context, socket, payload, ack))
    socket.on('lobby.create', (payload, ack) => handleCreateLobby(context, socket, payload, ack))
    socket.on('lobby.join', (payload, ack) => handleJoinLobby(context, socket, payload, ack))
    socket.on('lobby.selectRobot', (payload, ack) => handleSelectRobot(context, socket, payload, ack))
    socket.on('lobby.leave', (payload, ack) => handleLeaveLobby(context, socket, payload, ack))
    socket.on('lobby.start', (payload, ack) => handleStartLobby(context, socket, payload, ack))
    socket.on('membership.get', (payload, ack) => handleGetMembership(context, socket, payload, ack))

    socket.on('game.vote', (payload, ack) => handleVote(context, socket, payload, ack))
    socket.on('game.leave', (payload, ack) => handleLeaveGame(context, socket, payload, ack))
    socket.on('disconnect', () => handleSocketDisconnect(context, socket))
    socket.on('game.submitDecisions', (payload, ack) => handleSubmitDecisions(context, socket, payload, ack))
    socket.on('program.submit', (payload, ack) => handleSubmitProgram(context, socket, payload, ack))
    socket.on('upgrade.done', (payload, ack) => handleUpgradeDone(context, socket, payload, ack))
    socket.on('game.updateRegisters', (payload, ack) => handleUpdateRegisters(context, socket, payload, ack))
    socket.on('upgrade.use', (payload, ack) => handleUseUpgrade(context, socket, payload, ack))
    socket.on('upgrade.buy', (payload, ack) => handleBuyUpgrade(context, socket, payload, ack))
  })

  return io
}
