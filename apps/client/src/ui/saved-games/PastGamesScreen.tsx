import type { MapSummary, PastGame, PastGameDetail } from '@robo-rally/game-events'
import { useEffect, useState } from 'react'
import type { Api } from '../../application/api.ts'

function outcome(game: PastGame): string {
  switch (game.ending) {
    case 'FINISHED':
      return game.won ? 'you won' : `${game.winnerUsername ?? 'nobody'} won`
    case 'ABANDONED':
      return 'abandoned'
    case 'ABORTED':
      return 'stopped by a server error'
  }
}

export default function PastGamesScreen(
  { api, maps }: { api: Pick<Api, 'pastGames' | 'pastGame'>, maps: readonly MapSummary[] },
) {
  const [games, setGames] = useState<readonly PastGame[] | null>(null)
  const [detail, setDetail] = useState<PastGameDetail | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    void api.pastGames()
      .then(setGames)
      .catch((error: unknown) => {
        console.error(error)
        setFailed(true)
      })
  }, [api])

  function open(gameId: string) {
    void api.pastGame(gameId)
      .then(setDetail)
      .catch((error: unknown) => {
        console.error(error)
        setFailed(true)
      })
  }

  if (failed) return <p role="alert">Your games could not be loaded. Refresh and try again.</p>
  if (games === null) return <p role="status">Loading your games…</p>

  return (
    <>
      <ul aria-label="Past games">
        {games.length === 0 && <li role="status">You have not finished a game yet.</li>}
        {games.map((game) => (
          <li key={game.gameId}>
            <button className="entry-secondary-button" type="button" onClick={() => open(game.gameId)}>
              {game.name} · {maps.find((map) => map.id === game.mapId)?.name} · {game.roundCount} rounds · {outcome(game)}
              · {new Date(game.endedAt).toLocaleString()}
            </button>
          </li>
        ))}
      </ul>
      {detail && (
        <section aria-label={`${detail.game.name} roster`}>
          <h2>{detail.game.name}</h2>
          <ul>
            {detail.players.map((player, index) => (
              <li key={index}>
                {player.username} · {player.robotDesignId}
                · {player.lastCheckpoint}/{maps.find((map) => map.id === detail.game.mapId)?.checkpointCount} checkpoints
                {player.winner && ' · winner'}
                {player.left && ' · left early'}
              </li>
            ))}
          </ul>
          <button className="entry-secondary-button" type="button" onClick={() => setDetail(null)}>Close</button>
        </section>
      )}
    </>
  )
}
