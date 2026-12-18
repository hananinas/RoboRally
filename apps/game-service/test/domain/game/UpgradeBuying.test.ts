import { completeUpgrade, resolveRobotAction } from '../../activationTestHelper.js'
import { describe, expect, it } from 'vitest'
import { Card, Deck, Direction, UpgradeCard, UpgradeShop, type Game, Player } from '@/domain/game/index'
import { STARTING_ENERGY } from '@/domain/game/Player'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlayerSnapshot } from '../../fixtures.ts'

const at = (x: number, y: number) => ({ x: Integer(x), y: Integer(y) })

// Antenna at (0, 0), dish facing east. Robots on row 2 at distance 2 + x, so x orders priority.
function createGame({ robotsAt = [4, 1, 6], cards }: { robotsAt?: readonly number[]; cards?: readonly UpgradeCard[] } = {}) {
  // Every card turns left, so playing a round leaves the robots, and the priority order, in place.
  const deck = Array.from({ length: 20 }, (_, index) => new Card(`left-${index}`, 'TURN_LEFT'))
  const board = createTestBoard(createEmptyTileGrid(8, 4), { ...at(0, 0), angle: 0 }, [at(7, 3)])
  const snapshots = robotsAt.map((x) =>
    createTestPlayerSnapshot(at(x, 2), { direction: Direction.NORTH, deck: new Deck(deck) }))
  const shopCards = cards ?? Array.from({ length: 9 }, (_, index) =>
    new UpgradeCard(`card-${index}`, index % 2 === 0 ? 'RECHARGE' : 'HOVER_UNIT'))
  const game = createTestGame({ board, players: snapshots, upgradeShop: new UpgradeShop(shopCards) })
  const players = snapshots.map(({ playerId }) => game.players.find(({ id }) => id === playerId)!)
  return { game, players }
}

// Plays a full round, which ends in the upgrade phase with the shop open.
function openShop(game: Game, players: readonly Player[]): void {
  for (const player of players) {
    game.submitProgram(player.id, player.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()
  }
  while (!resolveRobotAction(game).roundConcluded) { /* resolve every register */ }
}

describe('Buying upgrades', () => {
  it('adds one programming card for each routine bought, including a fourth copy', () => {
    const { game, players } = createGame({ robotsAt: [1], cards: [new UpgradeCard('four', 'ENERGY_ROUTINE')] })
    const [buyer] = players
    buyer.gainEnergy(9)
    for (const id of ['one', 'two', 'three']) buyer.buyUpgrade(new UpgradeCard(id, 'ENERGY_ROUTINE'))._unsafeUnwrap()
    openShop(game, players)
    game.buyUpgrade(buyer.id, 'four')._unsafeUnwrap()
    completeUpgrade(game)
    const snapshot = Player.restore(game.snapshot.players[0]).snapshot(at(1, 2))
    expect(snapshot.upgrades).toHaveLength(4)
    expect(snapshot.deck.discardPile.filter(card => card.instruction === 'ENERGY_ROUTINE')).toHaveLength(4)
    expect(snapshot.energy).toBe(STARTING_ENERGY - 3)
  })

  it('draws an extra card in the next hand with Memory Stick', () => {
    const { game, players } = createGame({ robotsAt: [1], cards: [new UpgradeCard('stick', 'MEMORY_STICK')] })
    openShop(game, players)
    game.buyUpgrade(players[0].id, 'stick')._unsafeUnwrap()
    completeUpgrade(game)
    expect(players[0].hand).toHaveLength(10)
  })

  it('keeps the shop closed until the upgrade phase opens it', () => {
    const { game, players } = createGame()

    expect(game.upgradeShopState).toBeNull()
    expect(game.buyUpgrade(players[0].id, 'card-0')._unsafeUnwrapErr()).toBe('WRONG_PHASE')
  })

  it('deals one card per player and lets the robot closest to the antenna buy first (p. 4–5)', () => {
    const { game, players } = createGame()
    const [middle, closest] = players

    openShop(game, players)

    const shop = game.upgradeShopState!
    expect(shop.cards).toHaveLength(3)
    expect(shop.buyerId).toBe(closest.id)
    expect(game.buyUpgrade(middle.id, shop.cards[0].id)._unsafeUnwrapErr()).toBe('NOT_YOUR_TURN')
  })

  // Pressing Done is how a player passes: it ends their turn in the shop as well.
  it('takes turns in priority order as each player finishes without buying', () => {
    const { game, players } = createGame()
    const [middle, closest, farthest] = players
    openShop(game, players)

    game.markUpgradeDone(closest.id)._unsafeUnwrap()
    expect(game.upgradeShopState?.buyerId).toBe(middle.id)
    expect(game.buyUpgrade(closest.id, 'card-0')._unsafeUnwrapErr()).toBe('NOT_YOUR_TURN')
    game.markUpgradeDone(middle.id)._unsafeUnwrap()
    expect(game.upgradeShopState?.buyerId).toBe(farthest.id)

    expect(game.markUpgradeDone(farthest.id)._unsafeUnwrap().programmingStarted).toBe(true)
    expect(game.upgradeShopState).toBeNull()
  })

  it('leaves nobody to buy once every player has taken their turn', () => {
    const { game, players } = createGame({ robotsAt: [4, 1] })
    const [middle, closest] = players
    for (const player of players) player.gainEnergy(1)
    openShop(game, players)
    const [first, second] = game.upgradeShopState!.cards

    game.buyUpgrade(closest.id, first.id)._unsafeUnwrap()
    game.buyUpgrade(middle.id, second.id)._unsafeUnwrap()

    expect(game.upgradeShopState?.buyerId).toBeNull()
    expect(game.buyUpgrade(closest.id, 'card-4')._unsafeUnwrapErr()).toBe('NOT_YOUR_TURN')
  })

  it('pays the cost, installs the card and ends the turn', () => {
    const { game, players } = createGame()
    const [middle, closest] = players
    closest.gainEnergy(3)
    openShop(game, players)
    const [card] = game.upgradeShopState!.cards.filter(({ upgrade }) => upgrade === 'HOVER_UNIT')

    const bought = game.buyUpgrade(closest.id, card.id)._unsafeUnwrap()

    expect(bought).toEqual({ playerId: closest.id, card, energy: 8 - card.cost })
    expect(closest.upgrades).toEqual([card])
    expect(game.upgradeShopState?.cards).not.toContainEqual(card)
    expect(game.upgradeShopState?.buyerId).toBe(middle.id)
  })

  it('refuses a card the player cannot afford and keeps the turn', () => {
    const { game, players } = createGame({ cards: [new UpgradeCard('hover', 'HOVER_UNIT')], robotsAt: [4, 1] })
    const closest = players[1]
    closest.buyUpgrade(new UpgradeCard('firewall', 'FIREWALL'))._unsafeUnwrap()
    closest.buyUpgrade(new UpgradeCard('laser', 'DOUBLE_BARREL_LASER'))._unsafeUnwrap()
    openShop(game, players)

    expect(game.buyUpgrade(closest.id, 'hover')._unsafeUnwrapErr()).toBe('NOT_ENOUGH_ENERGY')
    expect(game.upgradeShopState).toMatchObject({ buyerId: closest.id })
    expect(game.upgradeShopState!.cards.map(({ id }) => id)).toEqual(['hover'])
  })

  it('refuses a card that is not for sale', () => {
    const { game, players } = createGame()
    openShop(game, players)

    expect(game.buyUpgrade(players[1].id, 'missing')._unsafeUnwrapErr()).toBe('CARD_NOT_IN_SHOP')
  })

  it('refuses a second Hover Unit and a fourth temporary upgrade without charging', () => {
    const { game, players } = createGame({
      cards: [new UpgradeCard('hover-2', 'HOVER_UNIT'), new UpgradeCard('recharge-4', 'RECHARGE')], robotsAt: [4, 1],
    })
    const closest = players[1]
    closest.buyUpgrade(new UpgradeCard('hover-1', 'HOVER_UNIT'))._unsafeUnwrap()
    for (const id of ['r1', 'r2', 'r3']) closest.buyUpgrade(new UpgradeCard(id, 'RECHARGE'))._unsafeUnwrap()
    openShop(game, players)

    expect(game.buyUpgrade(closest.id, 'hover-2')._unsafeUnwrapErr()).toBe('ALREADY_OWNED')
    expect(game.buyUpgrade(closest.id, 'recharge-4')._unsafeUnwrapErr()).toBe('UPGRADE_SLOTS_FULL')
    expect(closest.energy).toBe(STARTING_ENERGY - 1)
    expect(game.upgradeShopState?.buyerId).toBe(closest.id)
  })

  it('passes the turn on when the buying player leaves', () => {
    const { game, players } = createGame()
    const [middle, closest] = players
    openShop(game, players)

    game.removePlayer(closest.id)

    expect(game.upgradeShopState?.buyerId).toBe(middle.id)
  })

  it('rejects buying while the game is paused', () => {
    const { game, players } = createGame()
    const closest = players[1]
    openShop(game, players)
    game.pause()._unsafeUnwrap()

    expect(game.buyUpgrade(closest.id, 'card-0')._unsafeUnwrapErr()).toBe('GAME_PAUSED')
  })

  it('replaces every card when nobody bought, and only refills sold slots otherwise', () => {
    const { game, players } = createGame()
    const [middle, closest, farthest] = players
    closest.gainEnergy(1)
    openShop(game, players)
    const first = game.upgradeShopState!.cards.map(({ id }) => id)
    for (const player of [closest, middle, farthest]) game.markUpgradeDone(player.id)._unsafeUnwrap()

    openShop(game, players)
    const second = game.upgradeShopState!.cards.map(({ id }) => id)
    expect(second.some((id) => first.includes(id))).toBe(false)

    const bought = game.upgradeShopState!.cards.find(({ cost }) => cost <= 1)!
    game.buyUpgrade(closest.id, bought.id)._unsafeUnwrap()
    completeUpgrade(game)

    openShop(game, players)
    const third = game.upgradeShopState!.cards.map(({ id }) => id)
    expect(third).toHaveLength(3)
    expect(third.filter((id) => second.includes(id))).toHaveLength(2)
  })

  it('closes the shop once every player has finished the upgrade phase', () => {
    const { game, players } = createGame()
    openShop(game, players)

    completeUpgrade(game)

    expect(game.upgradeShopState).toBeNull()
    expect(game.buyUpgrade(players[0].id, 'card-0')._unsafeUnwrapErr()).toBe('WRONG_PHASE')
  })

  it('orders tied robots clockwise from the antenna dish', () => {
    // Both robots are 2 spaces away; the dish faces east, so (2, 0) comes before (0, 2).
    const board = createTestBoard(createEmptyTileGrid(4, 4), { ...at(0, 0), angle: 0 }, [at(3, 3)])
    const deck = () => new Deck(Array.from({ length: 20 }, (_, i) => new Card(`left-${i}`, 'TURN_LEFT')))
    const south = createTestPlayerSnapshot(at(0, 2), { deck: deck() })
    const east = createTestPlayerSnapshot(at(2, 0), { deck: deck() })
    const game = createTestGame({ board, players: [south, east] })

    openShop(game, game.players)
    expect(game.upgradeShopState?.buyerId).toBe(east.playerId)
    game.markUpgradeDone(east.playerId)._unsafeUnwrap()
    expect(game.upgradeShopState?.buyerId).toBe(south.playerId)
  })
})
