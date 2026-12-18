/*
 * Author: Malte Janssen - s254294
 */

import type { MapSummary } from '@robo-rally/game-events'
import express, { type Router } from 'express'
import type { CatalogMap, MapCatalog } from '@/infra/MapCatalog'
import { logError } from '@/logger'

const ICON_MAX_AGE_SECONDS = 3600

const DATA_URI = /^data:([\w.+-]+\/[\w.+-]+);base64,(.+)$/

function offer({ id, name, difficulty, gameLength, retired, board }: CatalogMap): MapSummary {
  return {
    id, name, difficulty, gameLength, retired,
    width: board.width, height: board.height, checkpointCount: board.checkpointCount,
  }
}

export function createMapRoutes(catalog: MapCatalog): Router {
  const routes = express.Router()

  routes.get('/maps', (_req, res) => {
    catalog.refresh()
    const maps: readonly MapSummary[] = catalog.all.map(offer)
    res.set('Cache-Control', 'no-cache')
    res.json(maps)
  })

  routes.get('/maps/:mapId/icon', (req, res) => {
    const found = catalog.requireMap(req.params.mapId)
    if (found.isErr()) {
      res.sendStatus(404)
      return
    }
    const map = found.value
    const parsed = DATA_URI.exec(map.icon)
    if (parsed === null) {
      logError('Stored a map icon that is not a base64 data URI', new Error('Unreadable icon'), {
        source: 'mapIcon', mapId: map.id, name: map.name,
      })
      res.sendStatus(500)
      return
    }
    const [, contentType, encoded] = parsed
    res.type(contentType)
    res.set('Cache-Control', `public, max-age=${ICON_MAX_AGE_SECONDS}`)
    res.send(Buffer.from(encoded, 'base64'))
  })

  return routes
}
