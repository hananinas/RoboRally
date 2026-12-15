import type { Instruction, Orientation } from '@robo-rally/game-events'
import type { Card } from '@/domain/game/Card'
import type { CardId, PlayerId } from '@/domain/game/ids'

export type CardSnapshot = Readonly<{
  id: CardId
  instruction: Instruction
}>

export function cardSnapshot(card: Card): CardSnapshot {
  return { id: card.id, instruction: card.instruction }
}

export type DeckSnapshot = Readonly<{
  drawPile: readonly CardSnapshot[]
  discardPile: readonly CardSnapshot[]
}>

export type PlayerSnapshot = Readonly<{
  playerId: PlayerId
  position: Readonly<{ x: number; y: number }>
  orientation: Orientation
  lastCheckpoint: number
  // Absent: the player has the starting energy.
  energy?: number
  hand: readonly CardSnapshot[]
  deck: DeckSnapshot
}>

export type GameSnapshot = Readonly<{
  completedRounds: number
  players: readonly PlayerSnapshot[]
  // Energy tiles that still hold their cube. Absent: every energy tile does.
  energyCubes?: readonly Readonly<{ x: number; y: number }>[]
}>
