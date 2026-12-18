import DraggedCard from '../src/ui/game/program/DraggedCard.tsx'
import useCardDrag from '../src/ui/game/program/useCardDrag.ts'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../src/index.css'
import '../src/ui/game/ActiveGame.css'
import BoardViewport from '../src/ui/game/board/BoardViewport.tsx'
import { RobotSpriteProvider } from '../src/ui/shared/robots/robotSprites.tsx'
import PlayerPanel from '../src/ui/game/players/PlayerPanel.tsx'
import ProgrammingHand from '../src/ui/game/program/ProgrammingHand.tsx'
import RegisterPanel from '../src/ui/game/program/RegisterPanel.tsx'
import useGameKeybinds from '../src/ui/game/program/useGameKeybinds.ts'
import { DEMO_BOARD, DEMO_ROBOTS } from '../src/domain/game/board/demoBoard.ts'
import { useRobotPlayback } from '../src/ui/game/board/useRobotPlayback.ts'
import type { ResolvedRobotAction } from '../src/domain/game/board/playback.ts'
import {
  moveCard,
  placeCard,
  isSubmittableProgram,
  removeCard,
  type ProgramCard,
  type Registers,
} from '../src/domain/game/gameState.ts'

export type BoardHarnessApi = {
  enqueue: (actions: readonly ResolvedRobotAction[]) => void
}

declare global {
  interface Window {
    boardFixture: BoardHarnessApi
  }
}

const fixtureDesigns = [{
  id: 'tank',
  name: 'Fixture tank',
  previewSize: 175,
  retired: false,
  sprite: `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">${
    Array.from({ length: 8 }, (_, index) => `<symbol id="fixtureRobotLayer${index}" viewBox="0 0 57 87">`
      + `<rect x="${8 + index}" y="30" width="22" height="42" rx="3" fill="var(--robot-colour)" />`
      + '</symbol>').join('')
  }</svg>`,
}]

const initialHand: readonly ProgramCard[] = Array.from({ length: 9 }, (_, index) => ({
  id: `board-fixture-card-${index}`,
  instruction: index % 2 === 0 ? 'MOVE_1' : 'TURN_LEFT',
}))

export default function BoardHarness() {
  const { robots, enqueue } = useRobotPlayback(DEMO_ROBOTS)
  const [hand, setHand] = useState(initialHand)
  const [registers, setRegisters] = useState<Registers>(() => Array(5).fill(null))
  const [registersPast, setRegistersPast] = useState<readonly Registers[]>([])
  const [registersFuture, setRegistersFuture] = useState<readonly Registers[]>([])
  const [confirmed, setConfirmed] = useState(false)

  useEffect(() => {
    window.boardFixture = { enqueue: (actions) => actions.forEach(enqueue) }
  }, [enqueue])

  const registeredCardIds = new Set(registers.flatMap((card) => card ? [card.id] : []))
  const handlePlaceCard = (card: ProgramCard, index: number) => {
    const next = placeCard(registers, card, index)
    if (next === registers) return
    setRegistersPast((past) => [...past, registers])
    setRegistersFuture([])
    setRegisters(next)
  }
  const handleRemove = (index: number) => {
    const next = removeCard(registers, index)
    if (next === registers) return
    setRegistersPast((past) => [...past, registers])
    setRegistersFuture([])
    setRegisters(next)
  }
  const handleMove = (fromIndex: number, toIndex: number) => {
    const next = moveCard(registers, fromIndex, toIndex)
    if (next === registers) return
    setRegistersPast((past) => [...past, registers])
    setRegistersFuture([])
    setRegisters(next)
  }
  const handleClearRegisters = () => {
    if (registers.every((card) => card === null)) return
    setRegistersPast((past) => [...past, registers])
    setRegistersFuture([])
    setRegisters(Array(5).fill(null))
  }
  const handleUndo = () => {
    if (registersPast.length === 0) return
    const previous = registersPast[registersPast.length - 1]
    setRegistersPast((past) => past.slice(0, -1))
    setRegistersFuture((future) => [...future, registers])
    setRegisters(previous)
  }
  const handleRedo = () => {
    if (registersFuture.length === 0) return
    const next = registersFuture[registersFuture.length - 1]
    setRegistersFuture((future) => future.slice(0, -1))
    setRegistersPast((past) => [...past, registers])
    setRegisters(next)
  }
  const handleSubmit = () => setConfirmed(true)
  const [highlightedIndex, highlightCard, pendingDelete, awaitingSubmitConfirm] = useGameKeybinds(
    hand, registeredCardIds, confirmed, handlePlaceCard, handleRemove,
    handleClearRegisters, handleUndo, handleRedo, handleSubmit, isSubmittableProgram(registers),
  )
  const cardDrag = useCardDrag({
    cards: hand,
    registers: registers,
    disabled: confirmed,
    onPlace: handlePlaceCard,
    onRemove: handleRemove,
    onMove: handleMove,
    onReorder: setHand,
  })
  return (
    <div className="game">
      <RobotSpriteProvider robots={fixtureDesigns}>
        <BoardViewport board={DEMO_BOARD} robots={robots} />
      </RobotSpriteProvider>
      <div className="game-overlay">
        <aside className="game-hud" aria-label="Game controls">
          <div className="game-hud__content">
            <PlayerPanel player={{ name: 'Board fixture player', lastCheckpoint: 0, energy: 0 }} damageCounts={{ drawPile: 0, discardPile: 0 }}
              checkpointCount={0} onLogout={() => {}} onSettings={() => {}} />
            <RegisterPanel
              registers={registers}
              activeRegister={null}
              disabled={confirmed}
              pendingDelete={pendingDelete}
              awaitingSubmitConfirm={awaitingSubmitConfirm}
              submission={confirmed ? 'accepted' : 'idle'}
              locked={confirmed}
              status="Programming"
              localDeadline={null}
              error={null}
              cardDrag={cardDrag}
              onConfirm={handleSubmit}
            />
          </div>
        </aside>
        <ProgrammingHand
          cards={hand}
          registeredCardIds={registeredCardIds}
          disabled={confirmed}
          highlightedIndex={highlightedIndex}
          onHighlightCard={highlightCard}
          cardDrag={cardDrag}
        />
        {cardDrag.drag && <DraggedCard drag={cardDrag.drag} />}
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<BoardHarness />)
