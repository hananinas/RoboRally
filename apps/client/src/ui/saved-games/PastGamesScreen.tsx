/*
 * Authors:
 * Nathan Dane - s244832
 * Bence Gattyan - s204773
 */

import type { MapSummary, PastGame, PastGameDetail, RobotDesign } from '@robo-rally/game-events'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Api } from '../../application/api.ts'
import useGameResource from './useGameResource.ts'
import GameRow, { gameDate, outcome } from './GameRow.tsx'
import GameSeat from '../shared/GameSeat.tsx'

type PastApi = Pick<Api, 'pastGames' | 'pastGame' | 'mapIconUrl'>

function Summary({ api, game, map, robots, back }: {
  api: PastApi
  game: PastGame
  map: MapSummary | undefined
  robots: readonly RobotDesign[]
  back: () => void
}) {
  const loadDetail = useCallback((signal: AbortSignal) => api.pastGame(game.gameId, signal), [api, game.gameId])
  const detail = useGameResource<PastGameDetail>(loadDetail)

  return (
    <section className="game-summary" aria-label="Game summary">
      <button type="button" className="game-back" autoFocus onClick={back}>← Past games</button>
      <h2 className="waiting-lobby__title">{game.name}</h2>
      <p className="waiting-lobby__status">
        {outcome(game)} · {map?.name ?? 'Unknown map'} · {game.roundCount} {game.roundCount === 1 ? 'round' : 'rounds'} · {gameDate(game.endedAt)}
      </p>
      {detail === 'failed' ? <p role="alert">Couldn’t load the players. Go back and try again.</p>
        : !detail ? <p role="status">Loading players…</p> : (
          <>
            <p className="waiting-lobby__heading"><span>Players</span><span>Checkpoints</span></p>
            <ul className="waiting-lobby__players">
              {detail.players.map((player, index) => (
                <GameSeat key={index} player={player} robots={robots} total={map?.checkpointCount} />
              ))}
            </ul>
          </>
        )}
    </section>
  )
}

export default function PastGamesScreen({ api, maps, robots }: {
  api: PastApi; maps: readonly MapSummary[]; robots: readonly RobotDesign[]
}) {
  const games = useGameResource(api.pastGames)
  const previous = useRef<HTMLButtonElement | null>(null)
  const [selected, setSelected] = useState<PastGame | null>(null)

  useEffect(() => {
    if (!selected) previous.current?.focus()
  }, [selected])

  if (games === 'failed') return <p role="alert">Couldn’t load past games. Refresh and try again.</p>
  if (games === null) return <p role="status">Loading your games…</p>

  return (
    <>
      {selected && <Summary api={api} game={selected} map={maps.find((map) => map.id === selected.mapId)}
        robots={robots} back={() => setSelected(null)} />}
      <ul className="lobby-list game-list" hidden={!!selected} aria-label="Past games">
        {games.length === 0 && <li role="status">No past games yet.</li>}
        {games.map((game) => (
          <GameRow key={game.gameId} game={game} mapIconUrl={api.mapIconUrl} map={maps.find((map) => map.id === game.mapId)}
            onClick={(event) => {
              previous.current = event.currentTarget
              setSelected(game)
            }} />
        ))}
      </ul>
    </>
  )
}
