/*
 * Author: Malte Janssen - s254294
 */

import express, { type Router } from 'express'
import type { RobotDesignRepository } from '@/infra/RobotDesignRepository'

export function createRobotDesignRoutes(robotDesigns: RobotDesignRepository): Router {
  const routes = express.Router()

  routes.get('/robot-designs', (_req, res) => {
    res.set('Cache-Control', 'no-cache')
    res.json(robotDesigns.loadAll())
  })

  return routes
}
