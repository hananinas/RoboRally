import { createServer } from 'node:http'
import express from 'express'
import { parseAppConfig } from '@/config'
import { createGameSocketServer } from '@/transport/socketio/gameServer'
import { createAuthRoutes } from '@/transport/http/authRoutes'
import { createColorRoutes } from '@/transport/http/colorRoutes'
import { createGameRoutes } from '@/transport/http/gameRoutes'
import { createMapRoutes } from '@/transport/http/mapRoutes'
import { createColorRepository } from '@/infra/ColorRepository'
import { createRobotDesignRepository } from '@/infra/RobotDesignRepository'
import { createRobotDesignRoutes } from '@/transport/http/robotDesignRoutes'
import { createSessionStore } from '@/auth/sessionStore'
import { createOidcClient } from '@/infra/oidcClient'
import { openDatabase } from '@/infra/database'
import { createGameRepository } from '@/infra/GameRepository'
import { createMapRepository } from '@/infra/MapRepository'
import { MapCatalog } from '@/maps/MapCatalog'
import { MembershipRegistry } from '@/membership/MembershipRegistry'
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

const httpApp = express()
httpApp.use(createAuthRoutes({
  oidcClient,
  sessionStore,
  kratosSettingsUrl: config.kratosSettingsUrl,
  refreshTokenTtlSeconds: config.refreshTokenTtlSeconds,
}))
httpApp.use(createMapRoutes(mapCatalog))
httpApp.use(createColorRoutes(colorRepository))
httpApp.use(createRobotDesignRoutes(robotDesignRepository))
httpApp.use(createGameRoutes({ gameLibrary: gameRepository, sessionStore, membershipRegistry }))
httpServer.on('request', httpApp)

const io = createGameSocketServer({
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
