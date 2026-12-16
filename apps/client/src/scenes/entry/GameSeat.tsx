import type { PastGamePlayer, RobotDesign } from '@robo-rally/game-events'
import { useRobotSprite } from '../../robotSprites.tsx'
import RobotPreview from './RobotPreview.tsx'
import './WaitingLobby.css'

export default function GameSeat({ player, robots, total }: {
  player: PastGamePlayer
  robots: readonly RobotDesign[]
  total: number | undefined
}) {
  const sprite = useRobotSprite(player.robotDesignId)
  const robot = robots.find((option) => option.id === player.robotDesignId)
  return (
    <li className="waiting-lobby__seat">
      <span className="waiting-lobby__portrait">
        <RobotPreview sprite={sprite} color={player.colorHex} />
      </span>
      <span className="waiting-lobby__name">
        {player.username}
        <small>{robot?.name ?? 'Unknown robot'}{player.left && ' · Left early'}</small>
      </span>
      {player.winner && <span className="waiting-lobby__badge waiting-lobby__badge--owner">Winner</span>}
      <span>{player.lastCheckpoint}{total !== undefined && ` / ${total}`}</span>
    </li>
  )
}
