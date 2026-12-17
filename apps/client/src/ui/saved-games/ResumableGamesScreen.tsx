import type { MapSummary, ResumableGame } from '@robo-rally/game-events'

type Props = {
  games: readonly ResumableGame[] | null
  failed: boolean
  maps: readonly MapSummary[]
  connectedSeatsByGameId: ReadonlyMap<string, number>
  disabled: boolean
  error: string | null
  onReopen: (gameId: string) => void
}

export default function ResumableGamesScreen(
  { games, failed, maps, connectedSeatsByGameId, disabled, error, onReopen }: Props,
) {
  if (games === null) {
    return failed
      ? <p role="alert">Your games could not be loaded. Refresh and try again.</p>
      : <p role="status">Loading your games…</p>
  }

  return (
    <>
      {error && <p className="entry-validation entry-validation--error" role="alert">{error}</p>}
      <ul aria-label="Resumable games">
        {games.length === 0 && <li role="status">No game is waiting for you.</li>}
        {games.map((game) => {
          const connectedSeats = connectedSeatsByGameId.get(game.gameId) ?? (game.assembling ? 1 : 0)
          return (
            <li key={game.gameId}>
              <button type="button" disabled={disabled} onClick={() => onReopen(game.gameId)}>
                {game.name} · {maps.find((map) => map.id === game.mapId)?.name} · {game.roundCount} rounds played
                · {game.playerCount} {game.playerCount === 1 ? 'seat' : 'seats'} held
                · last played {new Date(game.lastPlayedAt).toLocaleString()}
                {connectedSeats > 0 && ' · being assembled now'}
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}
