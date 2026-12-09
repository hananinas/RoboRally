import express, { type Router } from 'express'
import type { RobotRepository } from '@/infra/RobotRepository'

export function createRobotRoutes(robots: RobotRepository): Router {
  const routes = express.Router()

  routes.get('/robots', (_req, res) => {
    res.set('Cache-Control', 'no-cache')
    res.json(robots.loadOffered())
  })

  return routes
}
