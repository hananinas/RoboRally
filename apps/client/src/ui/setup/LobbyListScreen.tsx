/*
 * Authors:
 * Pratha - s261483
 * Abid - s252729
 * Nathan Dane - s244832
 */

import type { LobbySummary, MapId, MapSummary } from '@robo-rally/game-events'
import { useState } from 'react'
import MapLegend from './MapLegend.tsx'

// Cells in a board wider than this get too small in a single column.
const WIDE_BOARD = 18

function groupByDifficulty(maps: readonly MapSummary[]): [string, MapSummary[]][] {
  const groups: [string, MapSummary[]][] = []
  for (const map of maps) {
    const last = groups.at(-1)
    if (last?.[0] === map.difficulty) last[1].push(map)
    else groups.push([map.difficulty, [map]])
  }
  return groups
}

type LobbyListScreenProps = {
  username: string
  lobbies: readonly LobbySummary[]
  maps: readonly MapSummary[]
  mapsLoaded: boolean
  pending: boolean
  connected: boolean
  error: string | null
  onJoin: (lobbyId: string) => void
  onCreate: (mapId: MapId, name: string) => void
  onRefresh: () => void
  mapIconUrl: (mapId: MapId) => string
}

export default function LobbyListScreen({
  username, lobbies, maps, mapsLoaded, pending, connected, error, onJoin, onCreate, onRefresh, mapIconUrl,
}: LobbyListScreenProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creatingLobby, setCreatingLobby] = useState(false)
  const [selectedMap, setSelectedMap] = useState<MapId | null>(null)
  const [lobbyName, setLobbyName] = useState('')
  const selected = lobbies.find((lobby) => lobby.lobbyId === selectedId)
  const firstJoinable = lobbies.find((lobby) => lobby.playerCount < lobby.maxPlayers)
  const offered = maps.filter((map) => !map.retired)
  const selectedMapInfo = offered.find((map) => map.id === selectedMap)

  if (creatingLobby) {
    return (
      <section className="map-picker" aria-labelledby="map-selection-title">
        <h2 id="map-selection-title">Choose a map</h2>
        <div className="map-groups">
          {groupByDifficulty(offered).map(([difficulty, group]) => (
            <div className="map-difficulty" key={difficulty}>
              <h3 className="map-difficulty__name">{difficulty}</h3>
              <div className="map-options" role="group" aria-label={`${difficulty} maps`}>
                {group.map((map) => (
                  <button
                    className={[
                      'map-option',
                      map.id === selectedMap ? 'map-option--selected' : '',
                      map.width > WIDE_BOARD ? 'map-option--wide' : '',
                    ].filter(Boolean).join(' ')}
                    type="button"
                    key={map.id}
                    aria-pressed={map.id === selectedMap}
                    aria-label={map.name}
                    disabled={pending || !connected}
                    onClick={() => setSelectedMap(map.id)}
                  >
                    <img src={mapIconUrl(map.id)} alt="" loading="lazy" />
                    <span className="map-option__name">{map.name}</span>
                    <span className="map-option__length">{map.gameLength}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {offered.length > 0 && <MapLegend />}
        {offered.length === 0 && <p role="status">No maps are available.</p>}
        {selectedMapInfo && <p>Selected map: {selectedMapInfo.name}</p>}
        <label htmlFor="lobby-name">Lobby name</label>
        <input
          id="lobby-name"
          name="lobbyName"
          type="text"
          maxLength={50}
          required
          value={lobbyName}
          onChange={(event) => setLobbyName(event.target.value)}
        />
        {error && <p className="entry-validation entry-validation--error" role="alert">{error}</p>}
        <button className="entry-primary-button" type="button" disabled={pending || !connected || !selectedMap || !lobbyName.trim()} onClick={() => selectedMap && onCreate(selectedMap, lobbyName.trim())}>
          {pending ? 'Creating lobby…' : 'Create lobby'}
        </button>
        <button className="entry-secondary-button" type="button" disabled={pending} onClick={() => setCreatingLobby(false)}>
          Back to lobbies
        </button>
      </section>
    )
  }

  return (
    <>
      <p>{username}</p>
      <ul className="lobby-list" aria-label="Lobbies">
        {lobbies.length === 0 && !error && (
          <li><p className="lobby lobby--message" role="status">No lobby is open right now.</p></li>
        )}
        {lobbies.map((lobby) => (
          <li key={lobby.lobbyId}>
            <button
              type="button"
              className={lobby.lobbyId === selectedId ? 'lobby lobby--selected' : 'lobby'}
              aria-pressed={lobby.lobbyId === selectedId}
              disabled={pending || !connected || lobby.playerCount >= lobby.maxPlayers}
              autoFocus={lobby === firstJoinable}
              onClick={() => setSelectedId(lobby.lobbyId)}
            >
              <span className="lobby__details">
                <span className="lobby__name">{lobby.name}</span>
              </span>
              <span className="lobby__status">
                <span>{lobby.playerCount}/{lobby.maxPlayers} players</span>
                <span role="img" aria-label="Unlocked">
                  🔓
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!mapsLoaded && <p role="status">Loading maps…</p>}
      {mapsLoaded && offered.length === 0 && <p role="status">No maps are available.</p>}
      <button className="entry-secondary-button" type="button" disabled={pending || !connected || !mapsLoaded || offered.length === 0} onClick={() => {
        setSelectedMap(offered[0]?.id ?? null)
        setCreatingLobby(true)
      }}>Create lobby</button>
      <button className="entry-secondary-button" type="button" disabled={pending || !connected} onClick={onRefresh}>Refresh</button>
      {error && <p className="entry-validation entry-validation--error" role="alert">{error}</p>}
      <button
        className="entry-primary-button"
        disabled={pending || !connected || !selected || selected.playerCount >= selected.maxPlayers}
        onClick={() => selected && onJoin(selected.lobbyId)}
        type="button"
      >
        {pending ? 'Joining game…' : 'Join game'}
      </button>
    </>
  )
}
