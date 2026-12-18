/*
 * Authors: 
 * Nathan Dane - s244832
 * Malte Janssen - s254294
 */

import { createServer } from 'node:http'
import { parseAppConfig } from '@/config'
import { createSocketGateway } from '@/transport/socketio/socketGateway'
import { createHttpGateway } from '@/transport/http/httpGateway'
import { createColorRepository } from '@/infra/ColorRepository'
import { createRobotDesignRepository } from '@/infra/RobotDesignRepository'
import { createSessionStore } from '@/application/auth/sessionStore'
import { createOidcClient } from '@/infra/oidcClient'
import { openDatabase } from '@/infra/database'
import { createGameRepository } from '@/infra/GameRepository'
import { createMapRepository } from '@/infra/MapRepository'
import { MapCatalog } from '@/infra/MapCatalog'
import { MembershipRegistry } from '@/application/MembershipRegistry'
import { logError } from '@/logger'

process.on('uncaughtExceptionMonitor', (error, origin) => {
  logError('Unhandled process error', error, { source: 'process', origin })
})

const host = '127.0.0.1'
const config = parseAppConfig(process.env)
const oidcClient = await createOidcClient(config.oidc)
const sessionStore = createSessionStore({ oidcClient, refreshBufferSeconds: config.oidc.refreshBufferSeconds })
const httpServer = createServer()
const database = openDatabase(config.gameDataDir)
const mapCatalog = MapCatalog.load(createMapRepository(database))
const colorRepository = createColorRepository(database)
const robotDesignRepository = createRobotDesignRepository(database)
const gameRepository = createGameRepository(database)
const membershipRegistry = new MembershipRegistry()

httpServer.on('request', createHttpGateway({
  oidcClient,
  sessionStore,
  kratosSettingsUrl: config.kratosSettingsUrl,
  refreshTokenTtlSeconds: config.refreshTokenTtlSeconds,
  mapCatalog,
  colorRepository,
  robotDesignRepository,
  gameLibrary: gameRepository,
  membershipRegistry,
}))

const io = createSocketGateway({
  httpServer,
  sessionStore,
  membershipRegistry,
  gameRepository,
  mapCatalog,
  colorRepository,
  robotDesignRepository,
})

httpServer.listen(config.port, host, () => {
  console.log(`Game Service listening at http://${host}:${config.port}`)
})

let shuttingDown = false
function shutdown(): void {
  if (shuttingDown) return
  shuttingDown = true
  void io.close((error) => {
    database.close()
    if (!error) return
    console.error('Game Service failed to shut down cleanly', error)
    process.exitCode = 1
  })
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
