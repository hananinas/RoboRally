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
import {
  isDamageInstruction, isRoutine, purchaseError, type DamageInstruction, type Instruction, type PurchaseError,
} from '@robo-rally/game-events'
import { err, ok, type Result } from 'neverthrow'
import { Card } from '@/domain/game/Card'
import { Deck, HAND_SIZE } from '@/domain/game/Deck'
import { cardSnapshot, upgradeCardSnapshot, type PlayerSnapshot } from '@/domain/game/GameSnapshot'
import type { PlayerId, UpgradeCardId } from '@/domain/game/ids'
import { Registers } from '@/domain/game/Registers'
import { Robot } from '@/domain/game/Robot'
import { directionOf, orientationOf, type Position } from '@/domain/game/spatial'
import { UpgradeCard } from '@/domain/game/UpgradeCard'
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
  #upgrades: readonly UpgradeCard[] = []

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
    player.#upgrades = Object.freeze(state.upgrades.map(({ id, upgrade }) => new UpgradeCard(id, upgrade)))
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
      upgrades: this.#upgrades.map(upgradeCardSnapshot),
      hand: this.#hand.map(cardSnapshot),
      deck: this.deck.snapshot,
    }
  }

  drawHand(): void {
    this.#hand = this.deck.draw(HAND_SIZE + (this.hasUpgrade('MEMORY_STICK') ? 1 : 0))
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

  gainEnergy(amount = 1): void {
    if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError(`Invalid energy amount: ${amount}`)
    this.#energy += amount
  }

  // Installed upgrades, unused temporary upgrades and purchased routines, in the order they were added.
  get upgrades(): readonly UpgradeCard[] {
    return this.#upgrades
  }

  buyUpgrade(card: UpgradeCard): Result<void, PurchaseError> {
    const error = purchaseError(card, this.energy, this.upgrades)
    if (error) return err(error)

    this.#energy -= card.cost
    this.#upgrades = Object.freeze([...this.#upgrades, card])
    if (isRoutine(card.upgrade)) this.deck.discard([new Card(card.id, card.upgrade)])
    return ok(undefined)
  }

  hasUpgrade(upgrade: UpgradeCard['upgrade']): boolean {
    return this.#upgrades.some((owned) => owned.upgrade === upgrade)
  }

  // Removes an upgrade, for example a temporary one after use; undefined when the player does not hold it.
  removeUpgrade(cardId: UpgradeCardId): UpgradeCard | undefined {
    const card = this.#upgrades.find((owned) => owned.id === cardId)
    if (card) this.#upgrades = Object.freeze(this.#upgrades.filter((owned) => owned !== card))
    return card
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
