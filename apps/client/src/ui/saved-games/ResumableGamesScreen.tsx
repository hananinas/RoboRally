/*
 * Author: Nathan Dane - s244832
 */

import type { MapSummary } from '@robo-rally/game-events'
import type { Api } from '../../application/api.ts'
import useGameResource from './useGameResource.ts'
import GameRow from './GameRow.tsx'

type Props = {
  api: Pick<Api, 'resumableGames' | 'mapIconUrl'>
  revision: number
  maps: readonly MapSummary[]
  disabled: boolean
  error: string | null
  onReopen: (gameId: string) => void
}

export default function ResumableGamesScreen(
  { api, revision, maps, disabled, error, onReopen }: Props,
) {
  const games = useGameResource(api.resumableGames, revision)
  if (games === 'failed') return <p role="alert">Couldn’t load saved games. Select Saved games to retry.</p>
  if (!games) return <p role="status">Loading your games…</p>

  return (
    <>
      {error && <p className="entry-validation entry-validation--error" role="alert">{error}</p>}
      <ul className="lobby-list game-list" aria-label="Saved games">
        {games.length === 0 && <li role="status">No saved games yet.</li>}
        {games.map((game) => (
          <GameRow key={game.gameId} game={game} map={maps.find((map) => map.id === game.mapId)}
            mapIconUrl={api.mapIconUrl} disabled={disabled} onClick={() => onReopen(game.gameId)} />
        ))}
      </ul>
    </>
  )
}
