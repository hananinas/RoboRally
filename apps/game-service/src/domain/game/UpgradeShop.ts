import { randomUUID } from 'node:crypto'
import { upgradeCardSnapshot, type UpgradeShopSnapshot } from '@/domain/game/GameSnapshot'
import type { UpgradeCardId } from '@/domain/game/ids'
import { UPGRADE_CATALOG, UpgradeCard, type UpgradeName } from '@/domain/game/UpgradeCard'

// Copies of each upgrade in a game's upgrade deck: enough to fill a six-player shop with any mix.
export const UPGRADE_DECK_COPIES = 6

// The upgrade deck, its discard pile and the face-up cards for sale (2016 Game Guide, p. 5).
// Game decides who may buy; the shop only holds the cards.
export class UpgradeShop {
  #drawPile: UpgradeCard[]
  #discardPile: UpgradeCard[] = []
  #cards: UpgradeCard[] = []
  #replaceUnsold = false

  constructor(cards: readonly UpgradeCard[]) {
    this.#drawPile = [...cards]
  }

  static fromSnapshot({ replaceUnsold, cards, drawPile, discardPile }: UpgradeShopSnapshot): UpgradeShop {
    const restore = (pile: UpgradeShopSnapshot['cards']) => pile.map(({ id, upgrade }) => new UpgradeCard(id, upgrade))
    const shop = new UpgradeShop(restore(drawPile))
    shop.#cards = restore(cards)
    shop.#discardPile = restore(discardPile)
    shop.#replaceUnsold = replaceUnsold
    return shop
  }

  // A fresh deck with UPGRADE_DECK_COPIES of every upgrade in the catalog.
  static withFullDeck(): UpgradeShop {
    const upgrades = Object.keys(UPGRADE_CATALOG) as UpgradeName[]
    return new UpgradeShop(upgrades.flatMap((upgrade) =>
      Array.from({ length: UPGRADE_DECK_COPIES }, () => new UpgradeCard(randomUUID(), upgrade))))
  }

  // The face-up cards for sale, in the order they were dealt.
  get cards(): readonly UpgradeCard[] {
    return [...this.#cards]
  }

  get snapshot(): UpgradeShopSnapshot {
    return {
      replaceUnsold: this.#replaceUnsold,
      cards: this.#cards.map(upgradeCardSnapshot),
      drawPile: this.#drawPile.map(upgradeCardSnapshot),
      discardPile: this.#discardPile.map(upgradeCardSnapshot),
    }
  }

  // Start of the upgrade phase: if nobody bought since the last refill, the unsold cards are
  // discarded and a fresh set is dealt; otherwise only the empty slots are filled. The very
  // first refill deals the shop. Extra cards beyond one per player (after a player left) are
  // discarded too.
  refill(playerCount: number): void {
    if (!Number.isSafeInteger(playerCount) || playerCount < 0) {
      throw new RangeError(`Invalid player count: ${playerCount}`)
    }
    if (this.#replaceUnsold) this.#discardPile.push(...this.#cards.splice(0))
    this.#discardPile.push(...this.#cards.splice(playerCount))
    while (this.#cards.length < playerCount) {
      const card = this.#drawCard()
      if (!card) break
      this.#cards.push(card)
    }
    this.#replaceUnsold = true
  }

  // Removes a card from sale; undefined when no such card is for sale.
  take(cardId: UpgradeCardId): UpgradeCard | undefined {
    const index = this.#cards.findIndex((card) => card.id === cardId)
    if (index < 0) return undefined
    this.#replaceUnsold = false
    return this.#cards.splice(index, 1)[0]
  }

  // Returns a used or discarded upgrade to the discard pile, which refills the deck when it runs out.
  discard(card: UpgradeCard): void {
    this.#discardPile.push(card)
  }

  #drawCard(): UpgradeCard | undefined {
    if (this.#drawPile.length === 0) {
      this.#drawPile = this.#discardPile
      this.#discardPile = []
    }
    if (this.#drawPile.length === 0) return undefined
    // Drawing at random is equivalent to shuffling and drawing from the top.
    const index = Math.min(Math.floor(Math.random() * this.#drawPile.length), this.#drawPile.length - 1)
    return this.#drawPile.splice(index, 1)[0]
  }
}
