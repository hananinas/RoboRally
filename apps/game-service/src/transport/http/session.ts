/*
 * Author: Malte Janssen - s254294
 */

import type { RequestHandler, Response } from 'express'
import type { User } from '@robo-rally/game-events'
import { readSessionCookie } from '@/transport/sessionCookie'
import type { SessionStore } from '@/application/auth/sessionStore'

export function requireSession(sessionStore: SessionStore): RequestHandler {
  return (req, res, next) => {
    const { session } = readSessionCookie(req.headers.cookie, sessionStore)
    if (!session) {
      res.sendStatus(401)
      return
    }
    res.locals.sessionUser = { userId: session.sub, username: session.username } satisfies User
    next()
  }
}

export function sessionUser(res: Response): User {
  const user = res.locals.sessionUser as User | undefined
  if (user === undefined) throw new Error('requireSession is not mounted on this route')
  return user
}
