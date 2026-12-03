import { useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { Orientation, RebootDecision } from '@robo-rally/game-events'
import RobotPreview from '../../entry/RobotPreview.tsx'
import { robotOptionFor } from '../../entry/robotPreviews.ts'
import { orientationAngle, type Robot } from '../board/robotPlayback.ts'
import './RebootFacingPanel.css'

const facings: readonly Orientation[] = ['NORTH', 'EAST', 'SOUTH', 'WEST']

type Props = {
  choice: RebootDecision
  robot: Robot
  disabled: boolean
  onChoose: (facing: Orientation) => void
}

function TurnArrow({ right }: { right: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <g transform={right ? 'translate(24 0) scale(-1 1)' : undefined}>
        <path d="M4.6 10a8 8 0 1 1 1.65 8.15M4.6 4.5V10h5.5" />
      </g>
    </svg>
  )
}

export default function RebootFacingPanel({ choice, robot, disabled, onChoose }: Props) {
  const [angle, setAngle] = useState(() => orientationAngle[choice.orientation])
  const facingAt = (rotation: number) => facings[((rotation / 90) % 4 + 4) % 4]
  const facing = facingAt(angle)

  function turn(delta: -90 | 90) {
    if (disabled) return
    const next = angle + delta
    setAngle(next)
    onChoose(facingAt(next))
  }

  function handleTurnKey(event: KeyboardEvent) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    turn(event.key === 'ArrowLeft' ? -90 : 90)
  }

  return (
    <div className="reboot-facing" role="group" aria-label="Choose reboot facing" onKeyDown={handleTurnKey}>
      <div className="reboot-facing__controls">
        <button type="button" className="reboot-facing__turn" aria-label="Turn left 90 degrees"
          disabled={disabled} onClick={() => turn(-90)}>
          <TurnArrow right={false} />Left
        </button>
        <div className="reboot-facing__plate" aria-hidden="true">
          <div className="reboot-facing__rotor" style={{ '--reboot-facing-angle': angle + 'deg' } as CSSProperties}>
            <RobotPreview sprite={robotOptionFor(robot.robotSpriteId).sprite} color={robot.colour} />
          </div>
        </div>
        <button type="button" className="reboot-facing__turn" aria-label="Turn right 90 degrees"
          disabled={disabled} onClick={() => turn(90)}>
          <TurnArrow right />Right
        </button>
      </div>
      <p className="reboot-facing__readout" role="status">Facing <strong>{facing[0] + facing.slice(1).toLowerCase()}</strong></p>
    </div>
  )
}
