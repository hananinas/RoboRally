/*
 * Author: Malte Janssen - s254294
 */

import express, { type Router } from 'express'
import type { SessionStore } from '@/application/auth/sessionStore'
import type { GameLibrary } from '@/infra/GameRepository'
import type { MembershipRegistry } from '@/application/MembershipRegistry'
import { requireSession, sessionUser } from '@/transport/http/session'

export type GameRouteDeps = Readonly<{
  gameLibrary: GameLibrary
  sessionStore: SessionStore
  membershipRegistry: MembershipRegistry
}>

export function createGameRoutes({ gameLibrary, sessionStore, membershipRegistry }: GameRouteDeps): Router {
  const routes = express.Router()

  routes.use('/games', requireSession(sessionStore))

  routes.get('/games/resumable', (_req, res) => {
    const { userId } = sessionUser(res)
    const membership = membershipRegistry.getActiveMembership(userId)
    const attachedGameId = membership?.kind === 'game' ? membership.gameId : undefined
    res.set('Cache-Control', 'private, no-cache')
    res.json(gameLibrary.loadResumableGames(userId)
      .filter((game) => game.gameId !== attachedGameId)
      .map((game) => ({ ...game, assembling: membershipRegistry.getAssembly(game.gameId) !== undefined })))
  })

  routes.get('/games/past', (_req, res) => {
    res.set('Cache-Control', 'private, no-cache')
    res.json(gameLibrary.loadPastGames(sessionUser(res).userId))
  })

  routes.get('/games/past/:gameId', (req, res) => {
    const detail = gameLibrary.loadPastGameDetail(sessionUser(res).userId, req.params.gameId)
    if (detail === undefined) {
      res.sendStatus(404)
      return
    }
    res.set('Cache-Control', 'private, no-cache')
    res.json(detail)
  })

  return routes
}
