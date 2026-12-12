import type { ResumableGame } from '@robo-rally/game-events'
import { useEffect, useState } from 'react'

export default function ResumableGamesScreen() {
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
          {game.name} · {game.map.name} · {game.roundCount} rounds played
          · {game.playerCount} {game.playerCount === 1 ? 'seat' : 'seats'} held
          · last played {new Date(game.lastPlayedAt).toLocaleString()}
        </li>
      ))}
    </ul>
  )
}
