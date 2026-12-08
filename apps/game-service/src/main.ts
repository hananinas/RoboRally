import { createServer } from 'node:http'
import { parseAppConfig } from '@/config'
import { createGameSocketServer } from '@/transport/socketio/gameServer'
import { createAuthApp } from '@/transport/http/authRoutes'
import { createMapIconRoutes } from '@/transport/http/mapIconRoutes'
import { createSessionStore } from '@/auth/sessionStore'
import { createOidcClient } from '@/infra/oidcClient'
import { openDatabase } from '@/infra/database'
import { createGameRepository } from '@/infra/GameRepository'
import { createMapRepository } from '@/infra/MapRepository'
import { MapCatalog } from '@/maps/MapCatalog'
import { logError } from '@/logger'

process.on('uncaughtExceptionMonitor', (error, origin) => {
  logError('Unhandled process error', error, { source: 'process', origin })
})

const host = '127.0.0.1'
const config = parseAppConfig(process.env)
const oidcClient = await createOidcClient(config.oidc)
const sessionStore = createSessionStore({ oidcClient, refreshBufferSeconds: config.oidc.refreshBufferSeconds })
const httpServer = createServer()
const authApp = createAuthApp({
  oidcClient,
  sessionStore,
  kratosSettingsUrl: config.kratosSettingsUrl,
  refreshTokenTtlSeconds: config.refreshTokenTtlSeconds,
})
const database = openDatabase(config.gameDataDir)
const catalog = MapCatalog.load(createMapRepository(database))
const mapIconRoutes = createMapIconRoutes(catalog)

httpServer.on('request', (req, res) => {
  if (req.url?.startsWith('/auth/')) {
    authApp(req, res)
  } else if (req.url?.startsWith('/maps/')) {
    mapIconRoutes(req, res)
  }
})

const io = createGameSocketServer(
  httpServer,
  sessionStore,
  createGameRepository(database),
  catalog,
)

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
