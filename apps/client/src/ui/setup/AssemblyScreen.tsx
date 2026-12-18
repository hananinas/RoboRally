/*
 * Author: Nathan Dane - s244832
 */

import type { AssemblyView, MapSummary, RobotDesign } from '@robo-rally/game-events'
import { useRef } from 'react'
import GameSeat from '../shared/GameSeat.tsx'

type Props = {
  assembly: AssemblyView
  maps: readonly MapSummary[]
  robots: readonly RobotDesign[]
  userId: string
  disabled: boolean
  onStart: (absentUserIds: string[]) => void
  onBackOut: () => void
}

export default function AssemblyScreen({ assembly, maps, robots, userId, disabled, onStart, onBackOut }: Props) {
  const confirmation = useRef<HTMLDialogElement>(null)
  const map = maps.find((candidate) => candidate.id === assembly.mapId)
  const host = assembly.seats.find((seat) => seat.userId === assembly.ownerUserId)
  const owner = assembly.ownerUserId === userId
  const reconnecting = assembly.seats.filter((seat) => seat.presence === 'RECONNECTING')
  const absent = assembly.seats.filter((seat) => seat.presence === 'ABSENT')
  const here = assembly.seats.length - reconnecting.length - absent.length
  const absentUserIds = absent.map((seat) => seat.userId)
  const names = absent.map((seat) => seat.username).join(', ')

  return (
    <section className="game-summary" aria-labelledby="assembly-title">
      <h2 id="assembly-title" className="waiting-lobby__title">{assembly.name}</h2>
      <p className="waiting-lobby__status">{map?.name ?? 'Unknown map'} · Resume at round {assembly.roundCount + 1}</p>
      <p className="waiting-lobby__heading" aria-live="polite">
        <span>{here} of {assembly.seats.length} here</span><span>Checkpoints</span>
      </p>
      <ul className="waiting-lobby__players" aria-label="Players">
        {assembly.seats.map((seat) => (
          <GameSeat key={seat.userId} player={seat} robots={robots} total={map?.checkpointCount}
            self={seat.userId === userId} host={seat === host} />
        ))}
      </ul>
      <p role="status">
        {reconnecting.length > 0 ? `Waiting for ${reconnecting.map((seat) => seat.username).join(', ')} to reconnect.`
          : !owner ? `Waiting for ${host?.username ?? 'the host'} to resume.`
          : absent.length > 0 ? `Resuming now permanently removes ${names} from this game.`
          : 'Everyone is here.'}
      </p>
      <p>Leaving the room keeps your seat until the game resumes.</p>
      <div className="waiting-lobby__actions">
        <button className="entry-secondary-button" type="button" disabled={disabled} onClick={onBackOut}>
          Leave room
        </button>
        {owner && (
          <button className="entry-primary-button" type="button" disabled={disabled || reconnecting.length > 0}
            onClick={() => absent.length ? confirmation.current?.showModal() : onStart([])}>
            {absent.length ? 'Resume anyway…' : 'Resume game'}
          </button>
        )}
      </div>
      {/* Remount closed if the players covered by the confirmation change. */}
      {owner && absent.length > 0 && !reconnecting.length && (
        <dialog className="entry-panel" ref={confirmation} aria-labelledby="confirm-title"
          key={JSON.stringify(absentUserIds)}>
          <h2 id="confirm-title">Resume without {names}?</h2>
          <p>Anyone left out loses their seat and robot permanently and cannot rejoin this game.</p>
          <button className="entry-secondary-button" type="button" autoFocus onClick={() => confirmation.current?.close()}>
            Keep waiting
          </button>
          <button className="entry-primary-button" type="button" disabled={disabled} onClick={() => {
            confirmation.current?.close()
            onStart(absentUserIds)
          }}>Remove and resume</button>
        </dialog>
      )}
    </section>
  )
}
