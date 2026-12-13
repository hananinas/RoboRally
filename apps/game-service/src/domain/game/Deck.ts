import { randomUUID } from 'node:crypto'
import type { Instruction } from '@robo-rally/game-events'
import { Card } from '@/domain/game/Card'
import { cardSnapshot, type DeckSnapshot } from '@/domain/game/GameSnapshot'
import type { CardId } from '@/domain/game/ids'

export const HAND_SIZE = 9

export class Deck {
  #drawPile: Card[]
  #discardPile: Card[] = []

  constructor(cards: readonly Card[]) {
    this.#drawPile = [...cards]
  }

  // A player's private deck: one freshly identified card per listed instruction.
  static fromTemplate(instructions: readonly Instruction[]): Deck {
    return new Deck(instructions.map((instruction) => new Card(randomUUID(), instruction)))
  }

  static restore({ drawPile, discardPile }: DeckSnapshot): Deck {
    const deck = new Deck(drawPile.map((card) => new Card(card.id, card.instruction)))
    deck.#discardPile = discardPile.map((card) => new Card(card.id, card.instruction))
    return deck
  }

  get snapshot(): DeckSnapshot {
    return {
      drawPile: this.#drawPile.map(cardSnapshot),
      discardPile: this.#discardPile.map(cardSnapshot),
    }
  }

  add(cards: readonly Card[]): void {
    this.#drawPile.push(...cards)
  }

  discard(cards: readonly Card[]): void {
    this.#discardPile.push(...cards)
  }

  // Removes a card from the game entirely (e.g. a trashed Spam).
  remove(cardId: CardId): Card | undefined {
    for (const pile of [this.#drawPile, this.#discardPile]) {
      const index = pile.findIndex((card) => card.id === cardId)
      if (index >= 0) return pile.splice(index, 1)[0]
    }
    return undefined
  }

  // Drawing at random is equivalent to shuffling and drawing from the top, so
  // "draw the top card" is simply draw(1).
  draw(count: number): Card[] {
    const drawn = this.#drawFromPile(count)
    // If draw pile was exhausted, replenish from discard pile and draw the rest.
    if (drawn.length < count && this.#discardPile.length > 0) {
      this.#drawPile.push(...this.#discardPile)
      this.#discardPile = []
      drawn.push(...this.#drawFromPile(count - drawn.length))
    }
    return drawn
  }

  #drawFromPile(count: number): Card[] {
    const drawn: Card[] = []
    while (drawn.length < count && this.#drawPile.length > 0) {
      const index = Math.min(Math.floor(Math.random() * this.#drawPile.length), this.#drawPile.length - 1)
      drawn.push(...this.#drawPile.splice(index, 1))
    }
    return drawn
  }
}
