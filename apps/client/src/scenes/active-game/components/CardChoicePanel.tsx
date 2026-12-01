import type {
  PendingCardChoice,
  ResolvedInstruction,
} from '@robo-rally/game-events'
import { ProgramCardFace } from './ProgramCard.tsx'
import { cardPresentation } from './cardInstructions.ts'

type CardChoicePanelProps = {
  choice: PendingCardChoice
  status: string
  choosing: boolean
  disabled: boolean
  error: string | null
  onChoose?: (instruction: ResolvedInstruction) => void
}

function CardChoicePanel({
  choice,
  status,
  choosing,
  disabled,
  error,
  onChoose,
}: CardChoicePanelProps) {
  return (
    <div className="card-choice">
      <h3 className="register-panel__heading">
        {cardPresentation[choice.instruction].label}
        {' · Register '}
        {choice.registerIndex + 1}
      </h3>

      <div className="game-status">
        <p role="status">
          {choosing ? 'Sending choice…' : status}
        </p>

        {error && <p role="alert">{error}</p>}
      </div>

      {onChoose && (
        <div className="card-choice__actions">
          {choice.options.map((instruction) => (
            <button
              key={instruction}
              type="button"
              className="program-card program-card--hand"
              disabled={disabled || choosing}
              onClick={() => onChoose(instruction)}
            >
              <ProgramCardFace instruction={instruction} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default CardChoicePanel