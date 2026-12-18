/*
 * Authors:
 * Charlie Goddard - s245415
 * Nathan Dane - s244832
 */

import { useState } from 'react'
import type { DecisionGroup, SubmitDecisions } from '@robo-rally/game-events'
import type { Robot } from '../../../domain/game/board/playback.ts'
import RebootFacingPanel from './RebootFacingPanel.tsx'
import CardChoicePanel from './CardChoicePanel.tsx'
import { cardPresentation } from '../program/cardInstructions.ts'

type ConsoleProps = {
  group: DecisionGroup | null
  waitingFor: string
  robot?: Robot
  disabled: boolean
  submitting: boolean
  error: string | null
  onDone: (submission: SubmitDecisions) => void
}

function DecisionPages({ group, robot, disabled, submitting, error, onDone }: Omit<ConsoleProps, 'group' | 'waitingFor'> & { group: DecisionGroup }) {
  const [page, setPage] = useState(0)
  const [selections, setSelections] = useState<Partial<Record<string, string>>>(() =>
    Object.fromEntries(group.decisions.flatMap((decision) =>
      decision.kind === 'reboot' ? [[decision.id, decision.orientation]] : [])))
  const decision = group.decisions[page]
  const answers = group.decisions.flatMap(({ id }) => {
    const option = selections[id]
    return option === undefined ? [] : [{ decisionId: id, option }]
  })
  const locked = disabled || submitting
  const reboot = decision.kind === 'reboot'
  const onChoose = (option: string) => setSelections({ ...selections, [decision.id]: option })

  return (
    <>
      <div className={reboot ? 'interaction-console__controls reboot-facing__header' : 'interaction-console__controls'}>
        {group.decisions.length > 1 && (
          <nav className="interaction-console__pages" aria-label="Decision pages">
            <button type="button" aria-label="Previous decision" disabled={page === 0} onClick={() => setPage(page - 1)} />
            <span className="interaction-console__dots">
              {group.decisions.map(({ id }, index) => (
                <span
                  key={id}
                  className="interaction-console__dot"
                  role="img"
                  aria-label={`Decision ${index + 1}, ${selections[id] === undefined ? 'undecided' : 'decided'}`}
                  aria-current={page === index ? 'step' : undefined}
                  data-decided={selections[id] !== undefined}
                />
              ))}
            </span>
            <button type="button" aria-label="Next decision" disabled={page === group.decisions.length - 1} onClick={() => setPage(page + 1)} />
          </nav>
        )}
        <h2 className="register-panel__heading" aria-live="polite">
          {decision.kind === 'reboot' ? 'Reboot'
            : decision.kind === 'damage' ? `Replace ${cardPresentation[decision.instruction].label} damage`
            : cardPresentation[decision.instruction].label} · Register {decision.registerIndex + 1}
        </h2>
        <button
          type="button"
          className="register-panel__done"
          disabled={locked || answers.length !== group.decisions.length}
          onClick={() => onDone({ groupId: group.id, answers })}
        >
          {submitting ? 'Sending…' : 'Done'}
        </button>
      </div>
      <div className={reboot ? 'interaction-console__body reboot-facing__body' : 'interaction-console__body'}>
        {error && <p role="alert">{error}</p>}
        {decision.kind === 'reboot'
          ? robot && <RebootFacingPanel key={decision.id} choice={decision} robot={robot} disabled={locked} onChoose={onChoose} />
          : <CardChoicePanel choice={decision} selected={selections[decision.id]} disabled={locked} onChoose={onChoose} />}
      </div>
    </>
  )
}

export default function PlayerInteractionConsole({ group, waitingFor, ...controls }: ConsoleProps) {
  return (
    <section className="interaction-console hud-panel-surface" aria-label="Player Interaction Console">
      {group
        ? <DecisionPages key={group.id} group={group} {...controls} />
        : <p className="interaction-console__waiting">Waiting for {waitingFor} to choose.</p>}
    </section>
  )
}
