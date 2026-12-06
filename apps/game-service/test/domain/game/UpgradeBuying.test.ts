import { describe, expect, it } from 'vitest'
import { Direction, UpgradeCard, UpgradeShop } from '@/domain/game/index'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlacement } from '../../fixtures.ts'

const at = (x: number, y: number) => ({ x: Integer(x), y: Integer(y) })

// Antenna at (0, 0), dish facing east. Robots on row 2 at distance 2 + x, so x orders priority.
function createGame({ robotsAt = [4, 1, 6], cards }: { robotsAt?: readonly number[]; cards?: readonly UpgradeCard[] } = {}) {
  const board = createTestBoard(createEmptyTileGrid(8, 4), { ...at(0, 0), angle: 0 }, [at(7, 3)])
  const placements = robotsAt.map((x) => createTestPlacement(at(x, 2), { direction: Direction.NORTH }))
  const shopCards = cards ?? Array.from({ length: 9 }, (_, index) =>
    new UpgradeCard(`card-${index}`, index % 2 === 0 ? 'RECHARGE' : 'HOVER_UNIT'))
  const game = createTestGame({ board, players: placements, upgradeShop: new UpgradeShop(shopCards) })
  const players = placements.map(({ player }) => player)
  return { game, players }
}

describe('Buying upgrades', () => {
  it('keeps the shop closed until the upgrade phase opens it', () => {
    const { game, players } = createGame()

    expect(game.upgradeShopState).toBeNull()
    expect(game.buyUpgrade(players[0].id, 'card-0')._unsafeUnwrapErr()).toBe('SHOP_CLOSED')
    expect(game.passUpgrade(players[0].id)._unsafeUnwrapErr()).toBe('SHOP_CLOSED')
  })

  it('deals one card per player and lets the robot closest to the antenna buy first (p. 4–5)', () => {
    const { game, players: [middle, closest] } = createGame()

    const shop = game.openUpgradeShop()

    expect(shop.cards).toHaveLength(3)
    expect(shop.buyerId).toBe(closest.id)
    expect(game.passUpgrade(middle.id)._unsafeUnwrapErr()).toBe('NOT_YOUR_TURN')
  })

  it('takes turns in priority order until everyone has bought or passed', () => {
    const { game, players: [middle, closest, farthest] } = createGame()
    game.openUpgradeShop()

    expect(game.passUpgrade(closest.id).isOk()).toBe(true)
    expect(game.upgradeShopState?.buyerId).toBe(middle.id)
    expect(game.passUpgrade(middle.id).isOk()).toBe(true)
    expect(game.upgradeShopState?.buyerId).toBe(farthest.id)
    expect(game.passUpgrade(farthest.id).isOk()).toBe(true)

    expect(game.upgradeShopState?.buyerId).toBeNull()
    expect(game.passUpgrade(farthest.id)._unsafeUnwrapErr()).toBe('NOT_YOUR_TURN')
  })

  it('pays the cost, installs the card and ends the turn', () => {
    const { game, players: [middle, closest] } = createGame()
    closest.gainEnergy(3)
    const [card] = game.openUpgradeShop().cards.filter(({ upgrade }) => upgrade === 'HOVER_UNIT')

    const bought = game.buyUpgrade(closest.id, card.id)._unsafeUnwrap()

    expect(bought).toEqual({ playerId: closest.id, card, energy: 3 - card.cost })
    expect(closest.upgrades).toEqual([card])
    expect(game.upgradeShopState?.cards).not.toContainEqual(card)
    expect(game.upgradeShopState?.buyerId).toBe(middle.id)
  })

  it('refuses a card the player cannot afford and keeps the turn', () => {
    const { game, players: [, closest] } = createGame({ cards: [new UpgradeCard('hover', 'HOVER_UNIT')], robotsAt: [4, 1] })
    game.openUpgradeShop()

    expect(game.buyUpgrade(closest.id, 'hover')._unsafeUnwrapErr()).toBe('NOT_ENOUGH_ENERGY')
    expect(game.upgradeShopState).toMatchObject({ buyerId: closest.id })
    expect(game.upgradeShop.map(({ id }) => id)).toEqual(['hover'])
  })

  it('refuses a card that is not for sale', () => {
    const { game, players: [, closest] } = createGame()
    game.openUpgradeShop()

    expect(game.buyUpgrade(closest.id, 'missing')._unsafeUnwrapErr()).toBe('CARD_NOT_IN_SHOP')
  })

  it('refuses a second Hover Unit and a fourth temporary upgrade without charging', () => {
    const { game, players: [, closest] } = createGame({
      cards: [new UpgradeCard('hover-2', 'HOVER_UNIT'), new UpgradeCard('recharge-4', 'RECHARGE')], robotsAt: [4, 1],
    })
    closest.gainEnergy(5)
    closest.addUpgrade(new UpgradeCard('hover-1', 'HOVER_UNIT'))._unsafeUnwrap()
    for (const id of ['r1', 'r2', 'r3']) closest.addUpgrade(new UpgradeCard(id, 'RECHARGE'))._unsafeUnwrap()
    game.openUpgradeShop()

    expect(game.buyUpgrade(closest.id, 'hover-2')._unsafeUnwrapErr()).toBe('ALREADY_OWNED')
    expect(game.buyUpgrade(closest.id, 'recharge-4')._unsafeUnwrapErr()).toBe('UPGRADE_SLOTS_FULL')
    expect(closest.energy).toBe(5)
    expect(game.upgradeShopState?.buyerId).toBe(closest.id)
  })

  it('passes the turn on when the buying player leaves', () => {
    const { game, players: [middle, closest] } = createGame()
    game.openUpgradeShop()

    game.removePlayer(closest.id)

    expect(game.upgradeShopState?.buyerId).toBe(middle.id)
  })

  it('rejects buying while the game is paused', () => {
    const { game, players: [, closest] } = createGame()
    game.openUpgradeShop()
    game.pause()._unsafeUnwrap()

    expect(game.buyUpgrade(closest.id, 'card-0')._unsafeUnwrapErr()).toBe('GAME_PAUSED')
    expect(game.passUpgrade(closest.id)._unsafeUnwrapErr()).toBe('GAME_PAUSED')
  })

  it('replaces every card when nobody bought, and only refills sold slots otherwise', () => {
    const { game, players: [middle, closest, farthest] } = createGame()
    closest.gainEnergy(1)
    const first = game.openUpgradeShop().cards.map(({ id }) => id)
    for (const player of [closest, middle, farthest]) game.passUpgrade(player.id)

    const second = game.openUpgradeShop().cards.map(({ id }) => id)
    expect(second.some((id) => first.includes(id))).toBe(false)

    const bought = game.upgradeShop.find(({ cost }) => cost <= 1)!
    game.buyUpgrade(closest.id, bought.id)._unsafeUnwrap()
    const third = game.openUpgradeShop().cards.map(({ id }) => id)
    expect(third).toHaveLength(3)
    expect(third.filter((id) => second.includes(id))).toHaveLength(2)
  })

  it('closes the shop', () => {
    const { game, players: [, closest] } = createGame()
    game.openUpgradeShop()

    game.closeUpgradeShop()

    expect(game.upgradeShopState).toBeNull()
    expect(game.passUpgrade(closest.id)._unsafeUnwrapErr()).toBe('SHOP_CLOSED')
  })

  it('orders tied robots clockwise from the antenna dish', () => {
    // Both robots are 2 spaces away; the dish faces east, so (2, 0) comes before (0, 2).
    const board = createTestBoard(createEmptyTileGrid(4, 4), { ...at(0, 0), angle: 0 }, [at(3, 3)])
    const south = createTestPlacement(at(0, 2), { direction: Direction.NORTH })
    const east = createTestPlacement(at(2, 0), { direction: Direction.NORTH })
    const game = createTestGame({ board, players: [south, east] })

    expect(game.playersByPriority().map(({ id }) => id)).toEqual([east.player.id, south.player.id])
  })
})
