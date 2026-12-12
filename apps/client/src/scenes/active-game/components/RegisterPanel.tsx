import type { Instruction } from '@robo-rally/game-events'
import {
  registersAreFilled,
  type ClientGameState,
  type ProgramCard as Card,
  type RegisterTiming,
  type Registers,
} from '../gameState.ts'
import Panel from './Panel.tsx'
import { cardPresentation } from './cardInstructions.ts'
import ProgramCard, { ProgramCardFace } from './ProgramCard.tsx'
import ProgrammingCountdown from './ProgrammingCountdown.tsx'
import type useCardDrag from './useCardDrag.ts'

type RegisterPanelProps = {
  registers: Registers
  activeRegister: number | null
  activeInstruction?: Instruction
  executing?: boolean
  registerTimings?: readonly RegisterTiming[]
  disabled: boolean
  pendingDelete: boolean
  awaitingSubmitConfirm: boolean
  submission: ClientGameState['submission']
  locked: boolean
  status: string
  localDeadline: number | null
  error: string | null
  cardDrag: Pick<ReturnType<typeof useCardDrag>, 'drag' | 'dragHandlers' | 'isDragging'>
  onConfirm: () => void
}

type RegisterSlotProps = {
  card: Card | null
  index: number
  active: boolean
  activeInstruction?: Instruction
  dropTarget: boolean
  played: boolean
  disabled: boolean
  pendingDelete: boolean
  dragging: boolean
  dragHandlers: ReturnType<typeof useCardDrag>['dragHandlers']
}

// Renders one register slot.
function RegisterSlot({
  card,
  index,
  active,
  activeInstruction,
  dropTarget,
  played,
  disabled,
  pendingDelete,
  dragging,
  dragHandlers,
}: RegisterSlotProps) {
  const registerIndex = disabled ? undefined : index

  return (
    <li
      className={active ? 'register register--active' : 'register'}
      aria-current={active ? 'step' : undefined}
      data-active={active || undefined}
    >
      <div
        className="register__card register-card"
        data-register-index={registerIndex}
        data-empty={(!card && !activeInstruction) || dragging || undefined}
        data-drop-target={dropTarget || undefined}
        data-active={active || undefined}
        data-played={played || undefined}
        data-pending-delete={pendingDelete || undefined}
      >
        <span className="register-card__number">{index + 1}</span>
        {card ? (
          <ProgramCard
            card={card}
            size="register"
            label={`${cardPresentation[card.instruction].label}, remove from register ${index + 1}`}
            disabled={disabled}
            dragging={dragging}
            {...dragHandlers(card)}
          />
        ) : activeInstruction && (
          <span className="program-card program-card--register" role="img" aria-label={cardPresentation[activeInstruction].label}>
            <ProgramCardFace instruction={activeInstruction} />
          </span>
        )}
      </div>
    </li>
  )
}

// Renders the program registers.
function RegisterPanel({
  registers,
  activeRegister,
  activeInstruction,
  executing = false,
  registerTimings,
  disabled,
  pendingDelete,
  awaitingSubmitConfirm,
  submission,
  locked,
  status,
  localDeadline,
  error,
  cardDrag: { drag, dragHandlers, isDragging },
  onConfirm,
}: RegisterPanelProps) {
  return (
    <Panel className={executing ? 'register-panel register-panel--executing' : 'register-panel'}>
      <div className="register-panel__header">
        <div className="game-status">
          {!executing && <h2 className="register-panel__heading">Registers</h2>}
          <p role="status">{status}</p>
        </div>
        {localDeadline !== null && <ProgrammingCountdown localDeadline={localDeadline} />}
        {executing && activeRegister !== null && (
          <span className="register-panel__step">{activeRegister + 1} / {registers.length}</span>
        )}
      </div>
      {error && <p className="register-panel__error" role="alert">{error}</p>}
      <ol className="registers" data-registers-locked={locked || undefined}>
        {registers.map((card, index) => (
          <RegisterSlot
            key={index}
            card={card}
            index={index}
            active={index === activeRegister}
            activeInstruction={index === activeRegister ? activeInstruction : undefined}
            dropTarget={index === drag?.registerTarget?.index}
            played={card !== null && registerTimings?.[index] === 'past'}
            disabled={disabled}
            pendingDelete={pendingDelete}
            dragging={card !== null && isDragging(card)}
            dragHandlers={dragHandlers}
          />
        ))}
      </ol>
      {!executing && (
        <div className="register-panel__footer">
          <span>{registers.filter((card) => card !== null).length} / {registers.length} loaded</span>
          <button
            className={
              'register-panel__done' +
              (awaitingSubmitConfirm ? ' register-panel__done--awaiting-confirm' : '')
            }
            type="button"
            disabled={!registersAreFilled(registers) || disabled}
            onClick={onConfirm}
          >
            {submission === 'pending' ? 'Submitting…'
              : submission === 'accepted' ? 'Confirmed'
                : submission === 'uncertain' ? 'Awaiting server' : 'Done'}
          </button>
        </div>
      )}
    </Panel>
  )
}

export default RegisterPanel
