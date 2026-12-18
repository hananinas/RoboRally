import express, { type Express } from 'express'
import { API_ROOT } from '@/config'
import { createAuthRoutes, type AuthRouteDeps } from '@/transport/http/authRoutes'
import { createColorRoutes } from '@/transport/http/colorRoutes'
import { createGameRoutes, type GameRouteDeps } from '@/transport/http/gameRoutes'
import { createMapRoutes } from '@/transport/http/mapRoutes'
import { createNotFoundRoutes } from '@/transport/http/notFoundRoutes'
import { createRobotDesignRoutes } from '@/transport/http/robotDesignRoutes'
import type { ColorRepository } from '@/infra/ColorRepository'
import type { RobotDesignRepository } from '@/infra/RobotDesignRepository'
import type { MapCatalog } from '@/infra/MapCatalog'

export type HttpGatewayDeps = AuthRouteDeps & GameRouteDeps & Readonly<{
  mapCatalog: MapCatalog
  colorRepository: ColorRepository
  robotDesignRepository: RobotDesignRepository
}>

export function createHttpGateway(deps: HttpGatewayDeps): Express {
  const app = express()
  app.use(API_ROOT, createAuthRoutes(deps))
  app.use(API_ROOT, createMapRoutes(deps.mapCatalog))
  app.use(API_ROOT, createColorRoutes(deps.colorRepository))
  app.use(API_ROOT, createRobotDesignRoutes(deps.robotDesignRepository))
  app.use(API_ROOT, createGameRoutes(deps))
  // Last, so it only answers paths no route above claimed.
  app.use(API_ROOT, createNotFoundRoutes())
  return app
}
