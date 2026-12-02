import { useState } from 'react'
import type { DecisionGroup, SubmitDecisions } from '@robo-rally/game-events'
import CardChoicePanel from './CardChoicePanel.tsx'
import { cardPresentation } from './cardInstructions.ts'

type ConsoleProps = {
  group: DecisionGroup | null
  waiting: string | null
  disabled: boolean
  submitting: boolean
  error: string | null
  onDone: (submission: SubmitDecisions) => void
}

function DecisionPages({ group, disabled, submitting, error, onDone }: Omit<ConsoleProps, 'group' | 'waiting'> & { group: DecisionGroup }) {
  const [page, setPage] = useState(0)
  const [selections, setSelections] = useState<Partial<Record<string, string>>>({})
  const decision = group.decisions[page]
  const answers = group.decisions.flatMap(({ id }) => {
    const option = selections[id]
    return option === undefined ? [] : [{ decisionId: id, option }]
  })
  const locked = disabled || submitting

  return (
    <>
      <div className="interaction-console__controls">
        {group.decisions.length > 1 && (
          <nav className="interaction-console__pages" aria-label="Decision pages">
            <button type="button" aria-label="Previous decision" disabled={page === 0} onClick={() => setPage(page - 1)} />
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
            <button type="button" aria-label="Next decision" disabled={page === group.decisions.length - 1} onClick={() => setPage(page + 1)} />
          </nav>
        )}
        <h2 className="register-panel__heading">
          {cardPresentation[decision.instruction].label} · Register {decision.registerIndex + 1}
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
      <div className="interaction-console__body">
        {error && <p role="alert">{error}</p>}
        {decision.kind === 'card' && (
          <CardChoicePanel
            choice={decision}
            selected={selections[decision.id]}
            disabled={locked}
            onChoose={(option) => setSelections({ ...selections, [decision.id]: option })}
          />
        )}
      </div>
    </>
  )
}

export default function PlayerInteractionConsole({ group, waiting, ...controls }: ConsoleProps) {
  return (
    <section className="interaction-console hud-panel-surface" aria-label="Player Interaction Console">
      {group ? <DecisionPages key={group.id} group={group} {...controls} /> : (
        <>
          <h2 className="register-panel__heading">Player Interaction Console</h2>
          <div className="interaction-console__body">
            <p role={waiting ? 'status' : undefined} className="interaction-console__empty">{waiting ?? 'No interaction requested.'}</p>
          </div>
        </>
      )}
    </section>
  )
}
