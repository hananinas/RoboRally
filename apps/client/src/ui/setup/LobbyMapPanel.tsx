/*
 * Authors:
 * Pratha - s261483
 * Nathan Dane - s244832
 */

import type { MapId, MapSummary } from '@robo-rally/game-events'
import './LobbyMapPanel.css'

export default function LobbyMapPanel(
  { mapId, maps, mapIconUrl }: { mapId: MapId; maps: readonly MapSummary[]; mapIconUrl: (mapId: MapId) => string },
) {
  const map = maps.find((candidate) => candidate.id === mapId)
  return (
    <section className="entry-panel lobby-map-panel" aria-labelledby="lobby-map-heading">
      <img className="lobby-map-panel__preview" src={mapIconUrl(mapId)} alt={map ? `${map.name} map preview` : 'Map preview'} />
      <div className="lobby-map-panel__details">
        <h2 id="lobby-map-heading" className="entry-panel__eyebrow">Selected map</h2>
        <p className="lobby-map-panel__name">{map?.name}</p>
      </div>
    </section>
  )
}
