import type { CardDecision, ResolvedInstruction } from '@robo-rally/game-events'
import { ProgramCardFace } from './ProgramCard.tsx'

type Props = {
  choice: CardDecision
  selected?: string
  disabled: boolean
  onChoose: (instruction: ResolvedInstruction) => void
}

export default function CardChoicePanel({ choice, selected, disabled, onChoose }: Props) {
  return (
    <div className="card-choice__actions">
      {choice.options.map((instruction) => (
        <div className="card-choice__slot" key={instruction}>
          <button
            type="button"
            className="program-card program-card--hand"
            aria-pressed={selected === instruction}
            disabled={disabled}
            onClick={() => onChoose(instruction)}
          >
            <ProgramCardFace instruction={instruction} />
          </button>
        </div>
      ))}
    </div>
  )
}
