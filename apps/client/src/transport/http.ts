/*
 * Author: Bence Gattyan - s204773
 */

import type { Api } from '../application/api.ts'

export const API_ROOT = '/api'

export async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_ROOT}${path}`, init)
  if (!response.ok) throw new Error(`${path} answered ${response.status}`)
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    throw new Error(`${path} answered ${contentType || 'no content type'}`)
  }
  return await response.json() as T
}

export const api: Api = {
  colors: (signal) => fetchJson('/colors', { signal }),
  robotDesigns: (signal) => fetchJson('/robot-designs', { signal }),
  maps: (signal) => fetchJson('/maps', { signal }),
  resumableGames: (signal) => fetchJson('/games/resumable', { signal }),
  pastGames: (signal) => fetchJson('/games/past', { signal }),
  pastGame: (gameId, signal) => fetchJson(`/games/past/${gameId}`, { signal }),
  mapIconUrl: (mapId) => `${API_ROOT}/maps/${mapId}/icon`,
}
