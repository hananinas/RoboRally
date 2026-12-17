import type { MapSummary, PastGame, PastGameDetail, RobotDesign } from '@robo-rally/game-events'
import { useEffect, useRef, useState } from 'react'
import useGameResource from './useGameResource.ts'
import GameRow, { gameDate, outcome } from './GameRow.tsx'
import GameSeat from './GameSeat.tsx'

function Summary({ game, map, robots, back }: {
  game: PastGame
  map: MapSummary | undefined
  robots: readonly RobotDesign[]
  back: () => void
}) {
  const detail = useGameResource<PastGameDetail>(`/games/past/${game.gameId}`)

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

export default function PastGamesScreen({ maps, robots }: { maps: readonly MapSummary[]; robots: readonly RobotDesign[] }) {
  const games = useGameResource<readonly PastGame[]>('/games/past')
  const previous = useRef<HTMLButtonElement | null>(null)
  const [selected, setSelected] = useState<PastGame | null>(null)

  useEffect(() => {
    if (!selected) previous.current?.focus()
  }, [selected])

  if (games === 'failed') return <p role="alert">Couldn’t load past games. Refresh and try again.</p>
  if (games === null) return <p role="status">Loading your games…</p>

  return (
    <>
      {selected && <Summary game={selected} map={maps.find((map) => map.id === selected.mapId)}
        robots={robots} back={() => setSelected(null)} />}
      <ul className="lobby-list game-list" hidden={!!selected} aria-label="Past games">
        {games.length === 0 && <li role="status">No past games yet.</li>}
        {games.map((game) => (
          <GameRow key={game.gameId} game={game} map={maps.find((map) => map.id === game.mapId)}
            onClick={(event) => {
              previous.current = event.currentTarget
              setSelected(game)
            }} />
        ))}
      </ul>
    </>
  )
}
