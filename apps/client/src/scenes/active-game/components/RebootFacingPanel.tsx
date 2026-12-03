import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { Orientation, RebootChoice, SubmitRebootFacing } from '@robo-rally/game-events'
import RobotPreview from '../../entry/RobotPreview.tsx'
import { robotOptionFor } from '../../entry/robotPreviews.ts'
import { orientationAngle, type Robot } from '../board/robotPlayback.ts'
import './RebootFacingPanel.css'

const facings: readonly Orientation[] = ['NORTH', 'EAST', 'SOUTH', 'WEST']

type Props = {
  choice: RebootChoice
  robot?: Robot
  choosingPlayer?: string
  disabled: boolean
  onConfirm: (request: SubmitRebootFacing) => Promise<boolean>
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

export default function RebootFacingPanel({ choice, robot, choosingPlayer, disabled, onConfirm }: Props) {
  const [angle, setAngle] = useState(() => orientationAngle[choice.orientation])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(false)
  const sending = useRef(false)
  const locked = disabled || submitting
  const facing = facings[((angle / 90) % 4 + 4) % 4]
  const label = facing[0] + facing.slice(1).toLowerCase()

  function turn(delta: -90 | 90) {
    if (!locked && !sending.current) setAngle((current) => current + delta)
  }

  function handleTurnKey(event: KeyboardEvent) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    turn(event.key === 'ArrowLeft' ? -90 : 90)
  }

  async function confirm() {
    if (locked || sending.current) return
    sending.current = true
    setSubmitting(true)
    setError(false)
    try {
      if (await onConfirm({ choiceId: choice.id, orientation: facing })) return
    } catch {
      // Allow retry until the server closes this decision.
    }
    sending.current = false
    setSubmitting(false)
    setError(true)
  }

  return (
    <section className="interaction-console hud-panel-surface" aria-label="Player Interaction Console">
      {robot ? (
        <>
          <header className="interaction-console__header">
            <h2 className="register-panel__heading">Reboot · Register {choice.registerIndex + 1}</h2>
            <button type="button" className="register-panel__done" disabled={locked} onClick={() => void confirm()}>
              {submitting ? 'Sending…' : 'Done'}
            </button>
          </header>
          {error && <p className="interaction-console__error" role="alert">Could not confirm facing. Try again.</p>}
          <div className="reboot-facing" role="group" aria-label="Choose reboot facing" onKeyDown={handleTurnKey}>
            <div className="reboot-facing__controls">
              <button type="button" className="reboot-facing__turn" aria-label="Turn left 90 degrees"
                disabled={locked} onClick={() => turn(-90)}>
                <TurnArrow right={false} />Left
              </button>
              <div className="reboot-facing__plate" aria-hidden="true">
                <div className="reboot-facing__rotor" style={{ '--reboot-facing-angle': angle + 'deg' } as CSSProperties}>
                  <RobotPreview sprite={robotOptionFor(robot.robotSpriteId).sprite} color={robot.colour} />
                </div>
              </div>
              <button type="button" className="reboot-facing__turn" aria-label="Turn right 90 degrees"
                disabled={locked} onClick={() => turn(90)}>
                <TurnArrow right />Right
              </button>
            </div>
            <p className="reboot-facing__readout" role="status">Facing <strong>{label}</strong></p>
          </div>
        </>
      ) : (
        <p className="interaction-console__waiting" role="status">
          Waiting for {choosingPlayer ?? 'a player'} to choose a reboot facing.
        </p>
      )}
    </section>
  )
}
