import type { LobbyState } from '@robo-rally/game-events'
import { mapIconUrl } from './mapIcon.ts'
import './LobbyMapPanel.css'

export default function LobbyMapPanel({ lobby }: { lobby: Pick<LobbyState, 'map'> }) {
  return (
    <section className="entry-panel lobby-map-panel" aria-labelledby="lobby-map-heading">
      <img className="lobby-map-panel__preview" src={mapIconUrl(lobby.map.id)} alt={`${lobby.map.name} map preview`} />
      <div className="lobby-map-panel__details">
        <h2 id="lobby-map-heading" className="entry-panel__eyebrow">Selected map</h2>
        <p className="lobby-map-panel__name">{lobby.map.name}</p>
      </div>
    </section>
  )
}
