import { describe, expect, it } from 'vitest'
import { createBoard, Game, UPGRADE_DECK_COPIES, UpgradeCard, UpgradeShop } from '@/domain/game/index'
import { Integer } from '@/numbers'
import { createStandardTestGame, createTestPlayerSnapshot } from '../../fixtures.ts'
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
    const game = createStandardTestGame(createBoard(EMPTY_MAP_LAYOUT), 2)

    expect(game.upgradeShop).toEqual([])
    expect(game.snapshot.upgradeShop?.drawPile).toHaveLength(2 * UPGRADE_DECK_COPIES)
  })

  it('restores the shop and every player\'s upgrades from a saved game', () => {
    const board = createBoard(EMPTY_MAP_LAYOUT)
    const saved = createStandardTestGame(board, 2)
    const shop = new UpgradeShop([new UpgradeCard('r1', 'RECHARGE'), new UpgradeCard('h1', 'HOVER_UNIT')])
    shop.refill(1)
    const [first, second] = saved.snapshot.players
    const snapshot = {
      ...saved.snapshot,
      players: [{ ...first, upgrades: [{ id: 'h0', upgrade: 'HOVER_UNIT' as const }] }, second],
      upgradeShop: shop.snapshot,
    }

    const game = Game.fromSnapshot({ id: 'resumed', name: 'Resumed', board, snapshot })

    expect(game.players[0].upgrades.map(({ id, kind }) => ({ id, kind }))).toEqual([{ id: 'h0', kind: 'PERMANENT' }])
    expect(game.players[1].upgrades).toEqual([])
    expect(game.snapshot.upgradeShop).toEqual(shop.snapshot)
  })

  it('gives a game saved before upgrades existed a fresh deck and no upgrades', () => {
    const board = createBoard(EMPTY_MAP_LAYOUT)
    const player = createTestPlayerSnapshot(board.startTiles[0] ?? { x: Integer(1), y: Integer(1) })
    const { upgrades: _, ...oldPlayer } = player

    const game = Game.fromSnapshot({
      id: 'old', name: 'Old', board,
      snapshot: { completedRounds: 2, players: [oldPlayer], energyCubes: [] },
    })

    expect(game.players[0].upgrades).toEqual([])
    expect(game.snapshot.upgradeShop?.drawPile).toHaveLength(2 * UPGRADE_DECK_COPIES)
  })
})

describe('UpgradeShop snapshots', () => {
  it('restores the cards for sale and both piles, and keeps the cards on the next refill', () => {
    const shop = new UpgradeShop(Array.from({ length: 6 }, (_, index) => new UpgradeCard(`c${index}`, 'RECHARGE')))
    shop.refill(2)
    shop.discard(new UpgradeCard('used', 'RECHARGE'))

    const restored = UpgradeShop.fromSnapshot(shop.snapshot)

    expect(restored.snapshot).toEqual(shop.snapshot)
    restored.refill(2)
    expect(restored.cards.map(({ id }) => id)).toEqual(shop.cards.map(({ id }) => id))
  })
})
