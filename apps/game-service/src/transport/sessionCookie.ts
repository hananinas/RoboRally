/*
 * Author: Malte Janssen - s254294
 */

import { parseCookie } from 'cookie'
import { SESSION_COOKIE_NAME, type Session, type SessionStore } from '@/application/auth/sessionStore'

export function readSessionCookie(
  cookieHeader: string | undefined,
  sessionStore: SessionStore,
): { sessionId: string | undefined; session: Session | undefined } {
  const cookies = parseCookie(cookieHeader ?? '')
  const sessionId = cookies[SESSION_COOKIE_NAME]
  return { sessionId, session: sessionId ? sessionStore.get(sessionId) : undefined }
}
