/*
 * Author: Malte Janssen - s254294
 */

import express, { type Router } from 'express'
import type { ColorRepository } from '@/infra/ColorRepository'

export function createColorRoutes(colors: ColorRepository): Router {
  const routes = express.Router()

  routes.get('/colors', (_req, res) => {
    res.set('Cache-Control', 'no-cache')
    res.json(colors.loadOffered())
  })

  return routes
}
