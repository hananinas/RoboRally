/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 * Nathan Dane - s244832
 * Malte Janssen - s254294
 * Hanan Choudhary Hadayat- s253866
 * Eirik Sigurstein - s242338
 * Charlie Goddard - s245415
 */

import { randomUUID } from 'node:crypto'
import { Card } from '@/domain/game/Card'
import { isDamageInstruction, type DamageInstruction, type Instruction } from '@robo-rally/game-events'
import { Deck, HAND_SIZE } from '@/domain/game/Deck'
import { cardSnapshot, type PlayerSnapshot } from '@/domain/game/GameSnapshot'
import type { PlayerId } from '@/domain/game/ids'
import { Registers } from '@/domain/game/Registers'
import { Robot } from '@/domain/game/Robot'
import { directionOf, orientationOf, type Position } from '@/domain/game/spatial'

import type { UnsignedInteger } from '@/numbers'

// 2016 Game Guide: every player starts the game with five energy cubes.
export const STARTING_ENERGY = 5

export class Player {
  #hand: readonly Card[] = []
  #registers = Registers.empty()
  #spentDamage = new Set<Card>()
  #replacements: Card[] = []
  #repeatSources = new Map<number, Instruction | undefined>()
  private completedCheckpoint = 0
  #energy = STARTING_ENERGY

  constructor(
    readonly id: PlayerId,
    readonly robot: Robot,
    private readonly deck: Deck,
  ) {}

  static restore(state: PlayerSnapshot): Player {
    const robot = new Robot(randomUUID(), directionOf(state.orientation))
    const player = new Player(state.playerId, robot, Deck.restore(state.deck))
    player.#hand = state.hand.map((card) => new Card(card.id, card.instruction))
    player.completedCheckpoint = state.lastCheckpoint
    player.#energy = state.energy
    return player
  }

  get hand(): readonly Card[] {
    return [...this.#hand]
  }

  snapshot(position: Position): PlayerSnapshot {
    return {
      playerId: this.id,
      position: { x: position.x, y: position.y },
      orientation: orientationOf(this.robot.direction),
      lastCheckpoint: this.completedCheckpoint,
      energy: this.#energy,
      hand: this.#hand.map(cardSnapshot),
      deck: this.deck.snapshot,
    }
  }

  drawHand(): void {
    this.#hand = this.deck.draw(HAND_SIZE)
  }

  // Moves the cards to the discard pile, removing any that are in hand.
  discard(cards: readonly Card[]): void {
    const discarded = new Set(cards.map((card) => card.id))
    this.#hand = this.#hand.filter((card) => !discarded.has(card.id))
    this.deck.discard(cards)
  }

  // Empties the hand without discarding, once its remaining cards are held elsewhere.
  clearHand(): void {
    this.#hand = []
  }

  get lastCheckpoint(): number {
    return this.completedCheckpoint
  }

  // Energy cubes in the player's reserve.
  get energy(): number {
    return this.#energy
  }

  gainEnergy(): void {
    this.#energy++
  }

  get registers(): Registers {
    return this.#registers
  }

  updateRegisters(slots: readonly (Card | null)[]): void {
    this.#registers = Registers.of(slots)
  }

  get damageCounts() {
    return this.deck.damageCounts
  }

  drawReplacement(): Card | undefined {
    const [card] = this.deck.draw(1)
    if (card && !isDamageInstruction(card.instruction)) this.#replacements.push(card)
    return card
  }

  rememberRepeatSource(registerIndex: number, instruction: Instruction | undefined): void {
    this.#repeatSources.set(registerIndex, instruction)
  }

  instructionToRepeat(registerIndex: UnsignedInteger): Instruction | undefined {
    if (this.#repeatSources.has(registerIndex)) return this.#repeatSources.get(registerIndex)
    return this.#registers.cardAt(registerIndex).instruction
  }

  spendDamage(card: Card): void {
    this.#spentDamage.add(card)
  }

  get heldDamage(): readonly DamageInstruction[] {
    // An editable register can reference a card still in hand.
    const cards = new Set([...this.deck.cards, ...this.#hand])
    for (const card of this.#registers.slots) {
      if (card && !this.#spentDamage.has(card)) cards.add(card)
    }
    return [...cards].flatMap(({ instruction }) => isDamageInstruction(instruction) ? [instruction] : [])
  }

  discardProgram(): void {
    const program = this.#registers.program.filter((card) => !this.#spentDamage.has(card))
    this.discard([...program, ...this.#replacements])
  }

  resetRegisters(): void {
    this.#registers = Registers.empty()
    this.#spentDamage.clear()
    this.#replacements = []
    this.#repeatSources.clear()
  }

  completeCheckpoint(checkpointNumber: number): boolean {
    if (!Number.isSafeInteger(checkpointNumber) || checkpointNumber !== this.completedCheckpoint + 1) {
      return false
    }
    this.completedCheckpoint = checkpointNumber
    return true
  }
}
