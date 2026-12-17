import type { AssemblyView, MapSummary, RobotDesign } from '@robo-rally/game-events'
import RobotPreview from '../shared/robots/RobotPreview.tsx'
import { useRobotSprites } from '../shared/robots/robotSprites.tsx'
import { placeholderPreview } from '../shared/robots/robotPreviews.ts'
import './WaitingLobby.css'

type Props = {
  assembly: AssemblyView
  maps: readonly MapSummary[]
  robots: readonly RobotDesign[]
  userId: string
  disabled: boolean
  onStart: () => void
  onBackOut: () => void
}

const PRESENCE_LABELS = {
  CONNECTED: 'Here',
  RECONNECTING: 'Reconnecting',
  ABSENT: 'Away',
} as const

/** The waiting room of a reopened saved game: who holds each seat, and who is here. The player who reopened it starts it. */
export default function AssemblyScreen({ assembly, maps, robots, userId, disabled, onStart, onBackOut }: Props) {
  const sprites = useRobotSprites()
  const map = maps.find((candidate) => candidate.id === assembly.mapId)
  const owner = assembly.ownerUserId === userId
  const waitingFor = assembly.seats.filter((seat) => seat.presence === 'RECONNECTING').map((seat) => seat.username)
  const leftBehind = assembly.seats.filter((seat) => seat.presence === 'ABSENT').map((seat) => seat.username)

  const ownerStatus = waitingFor.length > 0
    ? `Waiting for ${waitingFor.join(', ')} to come back.`
    : leftBehind.length > 0
      ? `Starting now continues without ${leftBehind.join(', ')}.`
      : 'Everyone is here. Start when ready.'

  return (
    <section className="waiting-lobby" aria-labelledby="assembly-title">
      <h2 id="assembly-title" className="waiting-lobby__title">{assembly.name}</h2>
      <p className="waiting-lobby__status">{owner ? ownerStatus : 'Waiting for the owner to continue the game.'}</p>
      <div aria-live="polite" aria-atomic="true">
        <p className="waiting-lobby__heading">
          <span>Players</span>
          <span>{map?.name} · {assembly.roundCount} {assembly.roundCount === 1 ? 'round' : 'rounds'} played</span>
        </p>
        <ul className="waiting-lobby__players" aria-label="Assembly seats">
          {assembly.seats.map((seat) => {
            const self = seat.userId === userId
            const seatIsOwner = seat.userId === assembly.ownerUserId
            const robot = robots.find((option) => option.id === seat.robotDesignId)
            const seatClasses = ['waiting-lobby__seat']
            if (self) seatClasses.push('waiting-lobby__seat--self')
            if (seat.presence !== 'CONNECTED') seatClasses.push('waiting-lobby__seat--away')
            return (
              <li className={seatClasses.join(' ')} key={seat.userId}>
                <span className="waiting-lobby__portrait" role="img" aria-label={`${robot?.name ?? 'Unknown'} robot`}>
                  <RobotPreview sprite={sprites.get(seat.robotDesignId) ?? placeholderPreview} color={seat.colorHex} />
                </span>
                <span className="waiting-lobby__name">{seat.username}</span>
                <span className="waiting-lobby__roles">
                  {seatIsOwner && <span className="waiting-lobby__badge waiting-lobby__badge--owner">Owner</span>}
                  <span className="waiting-lobby__badge">{PRESENCE_LABELS[seat.presence]}</span>
                  <span className="waiting-lobby__badge">
                    {seat.lastCheckpoint}/{map?.checkpointCount} checkpoints
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      </div>
      <div className="waiting-lobby__actions">
        {owner && (
          <button
            className="entry-primary-button"
            type="button"
            disabled={disabled || waitingFor.length > 0}
            onClick={onStart}
          >
            Continue game
          </button>
        )}
        <button className="entry-secondary-button" type="button" disabled={disabled} onClick={onBackOut}>
          Back out
        </button>
      </div>
    </section>
  )
}
