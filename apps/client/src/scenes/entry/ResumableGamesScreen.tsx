import type { MapSummary, ResumableGame } from '@robo-rally/game-events'
import useGameResource from './useGameResource.ts'
import GameRow from './GameRow.tsx'

type Props = {
  revision: number
  maps: readonly MapSummary[]
  disabled: boolean
  error: string | null
  onReopen: (gameId: string) => void
}

export default function ResumableGamesScreen(
  { revision, maps, disabled, error, onReopen }: Props,
) {
  const games = useGameResource<readonly ResumableGame[]>('/games/resumable', revision)
  if (games === 'failed') return <p role="alert">Couldn’t load saved games. Select Saved games to retry.</p>
  if (!games) return <p role="status">Loading your games…</p>

  return (
    <>
      {error && <p className="entry-validation entry-validation--error" role="alert">{error}</p>}
      <ul className="lobby-list game-list" aria-label="Saved games">
        {games.length === 0 && <li role="status">No saved games yet.</li>}
        {games.map((game) => (
          <GameRow key={game.gameId} game={game} map={maps.find((map) => map.id === game.mapId)}
            disabled={disabled} onClick={() => onReopen(game.gameId)} />
        ))}
      </ul>
    </>
  )
}
