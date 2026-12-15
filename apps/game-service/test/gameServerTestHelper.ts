import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createSessionStore, type SessionStore } from '@/auth/sessionStore'
import { MembershipRegistry } from '@/membership/MembershipRegistry'
import { userRoom } from '@/transport/socketio/connection/socketConnection'
import {
  createGameSocketServer, type GameSocket, type GameSocketServer, type GameSocketServerDeps,
} from '@/transport/socketio/gameServer'
import { fakeColorRepository } from './colorRepositoryTestHelper.ts'
import { createFakeMapCatalog } from './mapCatalogTestHelper.ts'
import { createFakeGameRepository } from './repositoryTestHelper.ts'
import { fakeRobotDesignRepository } from './robotDesignRepositoryTestHelper.ts'

export type ListeningTestServer = Readonly<{
  server: GameSocketServer
  sessionStore: SessionStore
  url: string
}>

function withDefaults(overrides: Partial<GameSocketServerDeps>): GameSocketServerDeps {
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

/** A socket server that never listens, for tests that drive it in process. */
export function createTestSocketServer(overrides: Partial<GameSocketServerDeps> = {}): GameSocketServer {
  return createGameSocketServer(withDefaults(overrides))
}

/** A socket server listening on a free port, with the URL clients connect to. */
export async function startTestSocketServer(
  overrides: Partial<GameSocketServerDeps> = {},
): Promise<ListeningTestServer> {
  const deps = withDefaults(overrides)
  const server = createGameSocketServer(deps)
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
export function sessionRooms(socket: GameSocket): Set<string> {
  const own = userRoom(socket.data.user.userId)
  return new Set([...socket.rooms].filter((room) => room !== own))
}
