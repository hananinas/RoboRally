/*
 * Authors:
 * Charlie Goddard - s245415
 * Nathan Dane - s244832
 */

import type { CardDecision, DamageDecision } from '@robo-rally/game-events'
import { ProgramCardFace } from '../program/ProgramCard.tsx'

type Props = {
  choice: CardDecision | DamageDecision
  selected?: string
  disabled: boolean
  onChoose: (option: string) => void
}

export default function CardChoicePanel({ choice, selected, disabled, onChoose }: Props) {
  return (
    <div className="card-choice__actions">
      {choice.options.map((value) => (
        <div className="card-choice__slot" key={value}>
          <button
            type="button"
            className="program-card program-card--hand"
            data-card-kind={choice.kind === 'damage' ? 'damage' : undefined}
            aria-pressed={selected === value}
            disabled={disabled}
            onClick={() => onChoose(value)}
          >
            <ProgramCardFace instruction={value} />
          </button>
        </div>
      ))}
    </div>
  )
}
