import { describe, expect, it } from 'vitest'
import { createBoard, createGame, UPGRADE_DECK_COPIES, UpgradeCard, UpgradeShop } from '@/domain/game/index'
import { EMPTY_MAP_LAYOUT } from '../../fixtures/boardLayouts.ts'

function cardsOf(count: number): UpgradeCard[] {
  return Array.from({ length: count }, (_, index) =>
    new UpgradeCard(`card-${index}`, index % 2 === 0 ? 'RECHARGE' : 'HOVER_UNIT'))
}

function ids(cards: readonly UpgradeCard[]): string[] {
  return cards.map(({ id }) => id)
}

describe('UpgradeShop', () => {
  it('starts empty and deals one card per player on the first refill', () => {
    const shop = new UpgradeShop(cardsOf(10))
    expect(shop.cards).toEqual([])

    shop.refill(3)

    expect(shop.cards).toHaveLength(3)
    expect(shop.snapshot.drawPile).toHaveLength(7)
    expect(shop.snapshot.discardPile).toEqual([])
  })

  it('fills only the empty slots when someone bought last round', () => {
    const shop = new UpgradeShop(cardsOf(10))
    shop.refill(3)
    const [sold, ...unsold] = shop.cards

    expect(shop.take(sold.id)).toBe(sold)
    shop.refill(3)

    expect(shop.cards).toHaveLength(3)
    expect(shop.cards.slice(0, 2)).toEqual(unsold)
    expect(ids(shop.cards)).not.toContain(sold.id)
    expect(shop.snapshot.discardPile).toEqual([])
  })

  it('discards the unsold cards and deals a fresh set when nobody bought (p. 5)', () => {
    const shop = new UpgradeShop(cardsOf(10))
    shop.refill(3)
    const unsold = ids(shop.cards)

    shop.refill(3)

    expect(shop.cards).toHaveLength(3)
    expect(ids(shop.cards).some((id) => unsold.includes(id))).toBe(false)
    expect(shop.snapshot.discardPile.map(({ id }) => id)).toEqual(unsold)
  })

  it('shuffles the discard pile back into the deck when the deck runs out', () => {
    const shop = new UpgradeShop(cardsOf(4))
    shop.refill(2)
    shop.refill(2)
    expect(shop.snapshot.drawPile).toEqual([])

    // Nobody bought again: the two unsold cards are discarded, and the deck refills from the discards.
    shop.refill(2)

    expect(shop.cards).toHaveLength(2)
    const total = shop.cards.length + shop.snapshot.drawPile.length + shop.snapshot.discardPile.length
    expect(total).toBe(4)
  })

  it('deals fewer cards when every card is sold or held by players', () => {
    const shop = new UpgradeShop(cardsOf(2))
    shop.refill(2)
    for (const card of shop.cards) shop.take(card.id)

    shop.refill(3)

    expect(shop.cards).toEqual([])
  })

  it('discards cards beyond one per player after a player left', () => {
    const shop = new UpgradeShop(cardsOf(10))
    shop.refill(3)
    const [kept, , dropped] = shop.cards
    shop.take(shop.cards[1].id)

    shop.refill(1)

    expect(shop.cards).toEqual([kept])
    expect(shop.snapshot.discardPile.map(({ id }) => id)).toEqual([dropped.id])
  })

  it('sells a card only once and reports a card that is not for sale', () => {
    const shop = new UpgradeShop(cardsOf(3))
    shop.refill(1)
    const [card] = shop.cards

    expect(shop.take('missing')).toBeUndefined()
    expect(shop.take(card.id)).toBe(card)
    expect(shop.take(card.id)).toBeUndefined()
  })

  it('puts used upgrades on the discard pile', () => {
    const shop = new UpgradeShop([])
    const used = new UpgradeCard('used', 'RECHARGE')

    shop.discard(used)
    shop.refill(1)

    expect(shop.cards).toEqual([used])
  })

  it.each([-1, 1.5, NaN])('rejects the invalid player count %s', (count) => {
    expect(() => new UpgradeShop([]).refill(count)).toThrow(RangeError)
  })

  it('builds a full deck with every upgrade in the catalog', () => {
    const shop = UpgradeShop.withFullDeck()
    const deck = shop.snapshot.drawPile

    expect(deck).toHaveLength(2 * UPGRADE_DECK_COPIES)
    expect(deck.filter(({ upgrade }) => upgrade === 'HOVER_UNIT')).toHaveLength(UPGRADE_DECK_COPIES)
    expect(deck.filter(({ upgrade }) => upgrade === 'RECHARGE')).toHaveLength(UPGRADE_DECK_COPIES)
    expect(new Set(deck.map(({ id }) => id)).size).toBe(deck.length)
  })
})

describe('Game upgrade shop', () => {
  it('owns a full upgrade deck and closes the shop until the first upgrade phase', () => {
    const game = createGame(createBoard(EMPTY_MAP_LAYOUT), 'Test game')

    expect(game.upgradeShop).toEqual([])
    expect(game.snapshot.upgradeShop.drawPile).toHaveLength(2 * UPGRADE_DECK_COPIES)
  })
})
