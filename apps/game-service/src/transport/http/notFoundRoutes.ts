/*
 * Author: Malte Janssen - s254294
 */

import express, { type Router } from 'express'

export function createNotFoundRoutes(): Router {
  const routes = express.Router()

  routes.use((_req, res) => {
    res.status(404).json({ error: 'NOT_FOUND' })
  })

  return routes
}
