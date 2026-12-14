import type { MapId, MapSummary } from '@robo-rally/game-events'
import { mapIconUrl } from './mapIcon.ts'
import './LobbyMapPanel.css'

export default function LobbyMapPanel({ mapId, maps }: { mapId: MapId; maps: readonly MapSummary[] }) {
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
