import { createServer, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createSessionStore, type SessionStore } from '@/auth/sessionStore'
import type { ColorRepository } from '@/infra/ColorRepository'
import type { GameRepository } from '@/infra/GameRepository'
import type { RobotDesignRepository } from '@/infra/RobotDesignRepository'
import type { MapCatalog } from '@/maps/MapCatalog'
import { createGameSocketServer, type GameSocketServer } from '@/transport/socketio/gameServer'
import { fakeColorRepository } from './colorRepositoryTestHelper.ts'
import { createFakeMapCatalog } from './mapCatalogTestHelper.ts'
import { createFakeGameRepository } from './repositoryTestHelper.ts'
import { fakeRobotDesignRepository } from './robotDesignRepositoryTestHelper.ts'

export type TestServerDependencies = Readonly<{
  httpServer: HttpServer
  sessionStore: SessionStore
  repository: GameRepository
  catalog: MapCatalog
  colors: ColorRepository
  robotDesigns: RobotDesignRepository
}>

export type ListeningTestServer = Readonly<{
  server: GameSocketServer
  sessionStore: SessionStore
  url: string
}>

function withDefaults(overrides: Partial<TestServerDependencies>): TestServerDependencies {
  return {
    httpServer: overrides.httpServer ?? createServer(),
    // Rejecting rather than stubbing: no test here expects a refresh, so an
    // attempted one should fail loudly instead of yielding undefined.
    sessionStore: overrides.sessionStore ?? createSessionStore({
      oidcClient: { refreshToken: () => Promise.reject(new Error('not used in this test')) },
      refreshBufferSeconds: 0,
    }),
    repository: overrides.repository ?? createFakeGameRepository(),
    catalog: overrides.catalog ?? createFakeMapCatalog(),
    colors: overrides.colors ?? fakeColorRepository(),
    robotDesigns: overrides.robotDesigns ?? fakeRobotDesignRepository(),
  }
}

function build({ httpServer, sessionStore, repository, catalog, colors, robotDesigns }: TestServerDependencies): GameSocketServer {
  return createGameSocketServer(httpServer, sessionStore, repository, catalog, colors, robotDesigns)
}

/** A socket server that never listens, for tests that drive it in process. */
export function createTestSocketServer(overrides: Partial<TestServerDependencies> = {}): GameSocketServer {
  return build(withDefaults(overrides))
}

/** A socket server listening on a free port, with the URL clients connect to. */
export async function startTestSocketServer(
  overrides: Partial<TestServerDependencies> = {},
): Promise<ListeningTestServer> {
  const dependencies = withDefaults(overrides)
  const { httpServer, sessionStore } = dependencies
  const server = build(dependencies)
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve))
  return { server, sessionStore, url: `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}` }
}
