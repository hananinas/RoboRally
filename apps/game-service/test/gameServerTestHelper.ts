import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createSessionStore, type SessionStore } from '@/application/auth/sessionStore'
import { MembershipRegistry } from '@/application/MembershipRegistry'
import { userRoom } from '@/transport/socketio/rooms'
import {
  createSocketGateway, type Socket, type SocketGateway, type SocketGatewayDeps,
} from '@/transport/socketio/socketGateway'
import { fakeColorRepository } from './colorRepositoryTestHelper.ts'
import { createFakeMapCatalog } from './mapCatalogTestHelper.ts'
import { createFakeGameRepository } from './repositoryTestHelper.ts'
import { fakeRobotDesignRepository } from './robotDesignRepositoryTestHelper.ts'

export type ListeningTestServer = Readonly<{
  server: SocketGateway
  sessionStore: SessionStore
  url: string
}>

function withDefaults(overrides: Partial<SocketGatewayDeps>): SocketGatewayDeps {
  return {
    httpServer: overrides.httpServer ?? createServer(),
    // Rejecting rather than stubbing: no test here expects a refresh, so an
    // attempted one should fail loudly instead of yielding undefined.
    sessionStore: overrides.sessionStore ?? createSessionStore({
      oidcClient: { refreshToken: () => Promise.reject(new Error('not used in this test')) },
      refreshBufferSeconds: 0,
    }),
    membershipRegistry: overrides.membershipRegistry ?? new MembershipRegistry(),
    gameRepository: overrides.gameRepository ?? createFakeGameRepository(),
    mapCatalog: overrides.mapCatalog ?? createFakeMapCatalog(),
    colorRepository: overrides.colorRepository ?? fakeColorRepository(),
    robotDesignRepository: overrides.robotDesignRepository ?? fakeRobotDesignRepository(),
  }
}

/** A gateway over an http server that never listens, for tests that drive it in process. */
export function createTestSocketServer(overrides: Partial<SocketGatewayDeps> = {}): SocketGateway {
  return createSocketGateway(withDefaults(overrides))
}

/** A gateway whose http server listens on a free port, with the URL clients connect to. */
export async function startTestSocketServer(
  overrides: Partial<SocketGatewayDeps> = {},
): Promise<ListeningTestServer> {
  const deps = withDefaults(overrides)
  const server = createSocketGateway(deps)
  await new Promise<void>((resolve) => deps.httpServer.listen(0, '127.0.0.1', resolve))
  return {
    server,
    sessionStore: deps.sessionStore,
    url: `http://127.0.0.1:${(deps.httpServer.address() as AddressInfo).port}`,
  }
}

/**
 * The rooms a socket holds besides `user:{userId}`, which every connection joins.
 */
export function sessionRooms(socket: Socket): Set<string> {
  const own = userRoom(socket.data.user.userId)
  return new Set([...socket.rooms].filter((room) => room !== own))
}
