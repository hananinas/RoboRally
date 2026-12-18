/*
 * Authors:
 * Nathan Dane - s244832
 * Bence Gattyan - s204773
 */

import { useEffect, useState } from 'react'

/**
 * Loads one thing the service holds outside the socket, again whenever `load` or `revision` changes.
 * `load` must be stable (memoised by the caller). Null while loading; 'failed' if the service could not answer.
 */
export default function useGameResource<T extends object>(
  load: (signal: AbortSignal) => Promise<T>, revision = 0,
) {
  const [data, setData] = useState<T | null | 'failed'>(null)
  useEffect(() => {
    const pending = new AbortController()
    void load(pending.signal)
      .then((result) => { if (!pending.signal.aborted) setData(result) })
      .catch(() => { if (!pending.signal.aborted) setData('failed') })
    return () => pending.abort()
  }, [load, revision])
  return data
}
