/*
 * Author: Bence Gattyan - s204773
 */

import type {
  ColorOption, MapId, MapSummary, PastGame, PastGameDetail, ResumableGame, RobotDesign,
} from '@robo-rally/game-events'

export const REFERENCE_UNAVAILABLE = 'REFERENCE_UNAVAILABLE'

/** Whether a request failed only because the caller abandoned it, which is nothing to report. */
export function wasAborted(signal: AbortSignal | undefined, error: unknown): boolean {
  return signal?.aborted === true || (error instanceof DOMException && error.name === 'AbortError')
}

/** What the client reads from the service outside the socket. Each one rejects when the service cannot answer. */
export type Api = Readonly<{
  colors: (signal?: AbortSignal) => Promise<readonly ColorOption[]>
  robotDesigns: (signal?: AbortSignal) => Promise<readonly RobotDesign[]>
  maps: (signal?: AbortSignal) => Promise<readonly MapSummary[]>
  resumableGames: (signal?: AbortSignal) => Promise<readonly ResumableGame[]>
  pastGames: (signal?: AbortSignal) => Promise<readonly PastGame[]>
  pastGame: (gameId: string, signal?: AbortSignal) => Promise<PastGameDetail>
  /** Where a map's preview image is. */
  mapIconUrl: (mapId: MapId) => string
}>
