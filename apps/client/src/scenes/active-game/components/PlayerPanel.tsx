import { useId, useState } from 'react'
import CheckpointProgress from './CheckpointProgress.tsx'
import EnergyCount from './EnergyCount.tsx'
import GameMenu from './GameMenu.tsx'
import Panel from './Panel.tsx'
import UpgradeList from './UpgradeList.tsx'
import type { UpgradeCard } from '@robo-rally/game-events'

type PlayerPanelProps = {
  player: { name: string; lastCheckpoint: number; energy: number; upgrades?: readonly UpgradeCard[] }
  onUseUpgrade?: (card: UpgradeCard) => void
  useUpgradeDisabled?: boolean
  robotColour?: string
  checkpointCount: number
  round?: number
  onLeave?: () => void
  leaveDisabled?: boolean
  onAdjourn?: () => void
  onLogout: () => void
  onSettings: () => void
}

// Shows collapsible player details.
function PlayerPanel({
  player, robotColour, checkpointCount, round, onUseUpgrade, useUpgradeDisabled, onLeave, leaveDisabled, onAdjourn, onLogout, onSettings,
}: PlayerPanelProps) {
  const [expanded, setExpanded] = useState(true)
  const detailsId = useId()

  return (
    <Panel className="player-panel">
      <header className="player-panel__header">
        <h1 className="player-panel__name" aria-label={player.name}>
          {robotColour && (
            <span
              className="robot-swatch"
              style={{ backgroundColor: robotColour }}
              aria-label="Robot colour"
              role="img"
            />
          )}
          {player.name}
        </h1>
        <div className="player-panel__actions">
          {round !== undefined && <p className="player-panel__round">Round {round}</p>}
          <button
            className="player-panel__toggle"
            type="button"
            aria-expanded={expanded}
            aria-controls={detailsId}
            aria-label={expanded ? 'Collapse player details' : 'Expand player details'}
            onClick={() => setExpanded((current) => !current)}
          />
          <GameMenu onLeave={onLeave} leaveDisabled={leaveDisabled} onAdjourn={onAdjourn}
            onLogout={onLogout} onSettings={onSettings} />
        </div>
      </header>
      <div id={detailsId} className="player-panel__details" hidden={!expanded}>
        {['Checkpoints', 'Health', 'Energy', 'Upgrades'].map((section) => (
          <section key={section} className="player-panel__detail">
            <h2>{section}</h2>
            {section === 'Checkpoints' && <CheckpointProgress collected={player.lastCheckpoint} total={checkpointCount} />}
            {section === 'Energy' && <EnergyCount energy={player.energy} />}
            {section === 'Upgrades' && (
              <UpgradeList upgrades={player.upgrades ?? []} onUse={onUseUpgrade} useDisabled={useUpgradeDisabled} />
            )}
          </section>
        ))}
      </div>
    </Panel>
  )
}

export default PlayerPanel
