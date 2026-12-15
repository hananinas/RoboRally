import type { MapId } from '@robo-rally/game-events'
import { API_ROOT } from '../../api.ts'

export function mapIconUrl(mapId: MapId): string {
  return `${API_ROOT}/maps/${mapId}/icon`
}
