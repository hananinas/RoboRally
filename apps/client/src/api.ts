export const API_ROOT = '/api'

export const REFERENCE_UNAVAILABLE = 'REFERENCE_UNAVAILABLE'

export async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_ROOT}${path}`, init)
  if (!response.ok) throw new Error(`${path} answered ${response.status}`)
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    throw new Error(`${path} answered ${contentType || 'no content type'}`)
  }
  return await response.json() as T
}

export function wasAborted(signal: AbortSignal | undefined, error: unknown): boolean {
  return signal?.aborted === true || (error instanceof DOMException && error.name === 'AbortError')
}
