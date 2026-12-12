import type { MapId } from '@robo-rally/game-events'

export function mapIconUrl(mapId: MapId): string {
  return `/maps/${mapId}/icon`
}
