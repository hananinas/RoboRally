/*
 * Author: Nathan Dane - s244832
 */

import type { MouseEventHandler } from 'react'
import type { MapId, MapSummary, PastGame, ResumableGame } from '@robo-rally/game-events'

export function outcome(game: PastGame) {
  if (game.ending === 'ABANDONED') return 'Abandoned'
  if (game.ending === 'ABORTED') return 'Server error'
  return game.won ? 'You won' : game.winnerUsername ? `${game.winnerUsername} won` : 'Finished'
}

export function gameDate(timestamp: number) {
  return new Date(timestamp).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function GameRow({ game, map, mapIconUrl, disabled, onClick }: {
  game: PastGame | ResumableGame
  map: MapSummary | undefined
  mapIconUrl: (mapId: MapId) => string
  disabled?: boolean
  onClick: MouseEventHandler<HTMLButtonElement>
}) {
  const past = 'ending' in game
  const open = !past && game.assembling
  const date = past ? game.endedAt : game.lastPlayedAt
  return (
    <li>
      <button type="button" className="lobby game-row" disabled={disabled} onClick={onClick}>
        {map && <img src={mapIconUrl(map.id)} alt="" loading="lazy" />}
        <span className="lobby__details">
          <strong>{game.name}</strong>
          <small>{map?.name ?? 'Unknown map'} · {game.roundCount} {game.roundCount === 1 ? 'round' : 'rounds'}
            {!past && ` · ${game.playerCount} ${game.playerCount === 1 ? 'player' : 'players'}`}
          </small>
        </span>
        <span className="lobby__status">
          <strong className={open ? 'game-row__live' : past && game.won ? 'game-row__won' : undefined}>
            {past ? outcome(game) : open ? 'Join room' : 'Open room'}
          </strong>
          <small title={new Date(date).toLocaleString()}>{!past && 'Last played '}{gameDate(date)}</small>
        </span>
      </button>
    </li>
  )
}
