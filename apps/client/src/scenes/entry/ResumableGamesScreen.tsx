import type { MapSummary, ResumableGame } from '@robo-rally/game-events'
import { useEffect, useState } from 'react'

type Props = {
  maps: readonly MapSummary[]
  disabled: boolean
  onReopen: (gameId: string) => void
}

export default function ResumableGamesScreen({ maps, disabled, onReopen }: Props) {
  const [games, setGames] = useState<readonly ResumableGame[] | null>(null)

  useEffect(() => {
    void fetch('/games/resumable')
      .then((response) => response.ok ? response.json() as Promise<readonly ResumableGame[]> : [])
      .then(setGames)
      .catch(() => setGames([]))
  }, [])

  if (games === null) return <p role="status">Loading your games…</p>

  return (
    <ul aria-label="Resumable games">
      {games.length === 0 && <li role="status">No game is waiting for you.</li>}
      {games.map((game) => (
        <li key={game.gameId}>
          <button type="button" disabled={disabled} onClick={() => onReopen(game.gameId)}>
            {game.name} · {maps.find((map) => map.id === game.mapId)?.name} · {game.roundCount} rounds played
            · {game.playerCount} {game.playerCount === 1 ? 'seat' : 'seats'} held
            · last played {new Date(game.lastPlayedAt).toLocaleString()}
          </button>
        </li>
      ))}
    </ul>
  )
}
