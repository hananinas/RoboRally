import type { MapSummary, ResumableGame } from '@robo-rally/game-events'
import { useEffect, useState } from 'react'
import { fetchJson } from '../../api.ts'

type Props = {
  maps: readonly MapSummary[]
  assembledByGameId: ReadonlyMap<string, number>
  disabled: boolean
  onReopen: (gameId: string) => void
}

export default function ResumableGamesScreen({ maps, assembledByGameId, disabled, onReopen }: Props) {
  const [games, setGames] = useState<readonly ResumableGame[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    void fetchJson<readonly ResumableGame[]>('/games/resumable')
      .then(setGames)
      .catch((error: unknown) => {
        console.error(error)
        setFailed(true)
      })
  }, [])

  if (failed) return <p role="alert">Your games could not be loaded. Refresh and try again.</p>
  if (games === null) return <p role="status">Loading your games…</p>

  return (
    <ul aria-label="Resumable games">
      {games.length === 0 && <li role="status">No game is waiting for you.</li>}
      {games.map((game) => {
        const assembled = assembledByGameId.get(game.gameId) ?? (game.assembling ? 1 : 0)
        return (
          <li key={game.gameId}>
            <button type="button" disabled={disabled} onClick={() => onReopen(game.gameId)}>
              {game.name} · {maps.find((map) => map.id === game.mapId)?.name} · {game.roundCount} rounds played
              · {game.playerCount} {game.playerCount === 1 ? 'seat' : 'seats'} held
              · last played {new Date(game.lastPlayedAt).toLocaleString()}
              {assembled > 0 && ' · being assembled now'}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
