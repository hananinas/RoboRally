/*
 * Author: Nathan Dane - s244832
 */

import type { AssemblySeat, PastGamePlayer, RobotDesign } from '@robo-rally/game-events'
import { useRobotSprite } from './robots/robotSprites.tsx'
import RobotPreview from './robots/RobotPreview.tsx'
import './waiting-lobby.css'

export default function GameSeat({ player, robots, total, self, host }: {
  player: AssemblySeat | PastGamePlayer
  robots: readonly RobotDesign[]
  total: number | undefined
  self?: boolean
  host?: boolean
}) {
  const sprite = useRobotSprite(player.robotDesignId)
  const away = 'presence' in player && player.presence !== 'CONNECTED'
  const badge = host ? 'Host' : 'winner' in player && player.winner ? 'Winner' : null
  const status = 'left' in player ? (player.left && 'Left early')
    : player.presence === 'RECONNECTING' ? 'Reconnecting…' : away && 'Away'
  const robot = robots.find((option) => option.id === player.robotDesignId)
  return (
    <li className={`waiting-lobby__seat${away ? ' waiting-lobby__seat--away' : ''}${self ? ' waiting-lobby__seat--self' : ''}`}>
      <span className="waiting-lobby__portrait">
        <RobotPreview sprite={sprite} color={player.colorHex} />
      </span>
      <span className="waiting-lobby__name">
        {player.username}{self && ' (you)'}
        <small>{robot?.name ?? 'Unknown robot'}{status && ` · ${status}`}</small>
      </span>
      {badge && <span className="waiting-lobby__badge waiting-lobby__badge--owner">{badge}</span>}
      <span>{player.lastCheckpoint}{total !== undefined && ` / ${total}`}</span>
    </li>
  )
}
