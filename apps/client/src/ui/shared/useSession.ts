/*
 * Author: Bence Gattyan - s204773
 */

import { useSyncExternalStore } from 'react'
import type { SessionStore, Session } from '../../application/session.ts'

export default function useSession(membership: SessionStore): Session {
  return useSyncExternalStore(
    (notify) => membership.subscribe(() => notify()),
    () => membership.state,
  )
}
