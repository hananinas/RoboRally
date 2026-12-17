/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 * Nathan Dane - s244832
 * Malte Janssen - s254294
 * Pratha - s261483
 * Hanan Choudhary Hadayat- s253866
 * Eirik Sigurstein - s242338
 */

import { handleListLobbies, handleCreateLobby, handleJoinLobby, handleSelectRobot, handleLeaveLobby, handleStartLobby } from '@/transport/socketio/handlers/lobbyHandlers'
import { handleGetMembership, handleSocketDisconnect } from '@/transport/socketio/handlers/membershipHandlers'
import { handleDetachGame, handleReopenGame, handleStartGame } from '@/transport/socketio/handlers/assemblyHandlers'
import { handleSubmitDecisions, handleLeaveGame, handleSubmitProgram, handleUpdateRegisters, handleUpgradeDone, handleVote } from '@/transport/socketio/handlers/gameHandlers'
import { handleClockGet } from '@/transport/socketio/handlers/clockHandlers'
import { authenticateSocket, rejectExpiredSession, validateSocketSession, recoverSocketSession } from '@/transport/socketio/connection/socketConnection'
import type { MembershipRegistry } from '@/application/MembershipRegistry'
import type { Server as HttpServer } from 'node:http'
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  User,
} from '@robo-rally/game-events'
import { Server, type Socket } from 'socket.io'
import type { Session, SessionStore } from '@/application/auth/sessionStore'
import type { GameRepository } from '@/infra/GameRepository'
import type { ColorRepository } from '@/infra/ColorRepository'
import type { RobotDesignRepository } from '@/infra/RobotDesignRepository'
import type { MapCatalog } from '@/infra/MapCatalog'
import { createAuthGatedAdapter } from '@/transport/socketio/connection/authGatedAdapter'
import { createSessionBridge } from '@/transport/socketio/sessionBridge'
import type { Publish } from '@/application/events'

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
  publish: Publish
  membershipRegistry: MembershipRegistry
  gameRepository: GameRepository
  mapCatalog: MapCatalog
  colorRepository: ColorRepository
  robotDesignRepository: RobotDesignRepository
}

export type GameSocketServerDeps = Readonly<
  Omit<SocketContext, 'io' | 'publish'> & { httpServer: HttpServer; sessionStore: SessionStore }
>

export function createGameSocketServer({
  httpServer,
  sessionStore,
  membershipRegistry,
  gameRepository,
  mapCatalog,
  colorRepository,
  robotDesignRepository,
}: GameSocketServerDeps): GameSocketServer {
  const io = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    {},
    GameSocketData
  >(httpServer, {
    connectionStateRecovery: { skipMiddlewares: false },
    pingInterval: 1000,
    pingTimeout: 1000,
    adapter: createAuthGatedAdapter(sessionStore, membershipRegistry),
  })
  const context: SocketContext = {
    io,
    publish: createSessionBridge(io),
    membershipRegistry, gameRepository, mapCatalog, colorRepository, robotDesignRepository,
  }
  httpServer.once('close', () => {
    for (const session of context.membershipRegistry.games) session.dispose()
  })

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
    socket.on('game.reopen', (payload, ack) => handleReopenGame(context, socket, payload, ack))
    socket.on('game.start', (payload, ack) => handleStartGame(context, socket, payload, ack))
    socket.on('game.detach', (payload, ack) => handleDetachGame(context, socket, payload, ack))

    socket.on('game.vote', (payload, ack) => handleVote(context, socket, payload, ack))
    socket.on('game.leave', (payload, ack) => handleLeaveGame(context, socket, payload, ack))
    socket.on('disconnect', () => handleSocketDisconnect(context, socket))
    socket.on('game.submitDecisions', (payload, ack) => handleSubmitDecisions(context, socket, payload, ack))
    socket.on('program.submit', (payload, ack) => handleSubmitProgram(context, socket, payload, ack))
    socket.on('upgrade.done', (payload, ack) => handleUpgradeDone(context, socket, payload, ack))
    socket.on('game.updateRegisters', (payload, ack) => handleUpdateRegisters(context, socket, payload, ack))
  })

  return io
}
