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

import { authenticateSocket, rejectExpiredSession, validateSocketSession, recoverSocketSession } from '@/transport/socketio/connection/socketConnection'
import type { MembershipRegistry } from '@/application/MembershipRegistry'
import type { Server as HttpServer } from 'node:http'
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  User,
} from '@robo-rally/game-events'
import { Server as IoServer, type Socket as IoSocket } from 'socket.io'
import type { Session, SessionStore } from '@/application/auth/sessionStore'
import type { GameRepository } from '@/infra/GameRepository'
import type { ColorRepository } from '@/infra/ColorRepository'
import type { RobotDesignRepository } from '@/infra/RobotDesignRepository'
import type { MapCatalog } from '@/infra/MapCatalog'
import { createAuthGatedAdapter } from '@/transport/socketio/connection/authGatedAdapter'
import { createSessionBridge } from '@/transport/socketio/sessionBridge'
import { registerSocketRoutes } from '@/transport/socketio/socketRouter'
import type { Publish } from '@/application/events'

export type SocketData = { user: User; authSession: Session; sessionId: string }

export type SocketGateway = IoServer<
  ClientToServerEvents,
  ServerToClientEvents,
  {},
  SocketData
>

export type Socket = IoSocket<ClientToServerEvents, ServerToClientEvents, {}, SocketData>

export type SocketContext = {
  io: SocketGateway
  publish: Publish
  membershipRegistry: MembershipRegistry
  gameRepository: GameRepository
  mapCatalog: MapCatalog
  colorRepository: ColorRepository
  robotDesignRepository: RobotDesignRepository
}

export type SocketGatewayDeps = Readonly<
  Omit<SocketContext, 'io' | 'publish'> & { httpServer: HttpServer; sessionStore: SessionStore }
>

export function createSocketGateway({
  httpServer,
  sessionStore,
  membershipRegistry,
  gameRepository,
  mapCatalog,
  colorRepository,
  robotDesignRepository,
}: SocketGatewayDeps): SocketGateway {
  const io = new IoServer<
    ClientToServerEvents,
    ServerToClientEvents,
    {},
    SocketData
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

    registerSocketRoutes(context, socket)
  })

  return io
}
