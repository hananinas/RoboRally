/*
 * Author: Abid - s252729
 */

import type { Standing } from '../../../domain/game/gameState.ts'
import CheckpointProgress from '../players/CheckpointProgress.tsx'
import './FinalStandings.css'

// At game end the top-left player cards become the standings: one card per player, in place order,
// including the player's own card.
export default function FinalStandings({ standings, checkpointCount }: {
  standings: readonly Standing[]
  checkpointCount: number
}) {
  if (standings.length === 0) return null

  return (
    <aside className="final-standings" aria-label="Final standings">
      <h2 className="final-standings__title">Final standings</h2>
      <ol className="final-standings__list">
        {standings.map((standing) => (
          <li
            key={standing.playerId}
            className="final-standings__card hud-panel-surface"
            data-winner={standing.isWinner || undefined}
            data-you={standing.isYou || undefined}
          >
            <span className="final-standings__place">{standing.place}.</span>
            <span
              className="robot-swatch final-standings__colour"
              style={{ backgroundColor: standing.colour }}
              aria-hidden="true"
            />
            <span className="final-standings__name">
              {standing.username}
              {standing.isYou && <span className="final-standings__tag"> (you)</span>}
              {standing.left && <span className="final-standings__tag"> (left)</span>}
            </span>
            <span className="final-standings__checkpoints">
              <CheckpointProgress collected={standing.lastCheckpoint} total={checkpointCount} />
            </span>
            {standing.isWinner && <span className="final-standings__winner">Winner</span>}
          </li>
        ))}
      </ol>
    </aside>
  )
}
