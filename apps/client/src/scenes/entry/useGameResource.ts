import { useEffect, useState } from 'react'
import { fetchJson } from '../../api.ts'

export default function useGameResource<T extends object>(path: string, revision = 0) {
  const [data, setData] = useState<T | null | 'failed'>(null)
  useEffect(() => {
    const pending = new AbortController()
    void fetchJson<T>(path, { signal: pending.signal })
      .then((result) => { if (!pending.signal.aborted) setData(result) })
      .catch(() => { if (!pending.signal.aborted) setData('failed') })
    return () => pending.abort()
  }, [path, revision])
  return data
}
