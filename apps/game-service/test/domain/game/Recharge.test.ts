import { resolveRobotAction } from '../../activationTestHelper.js'
import { describe, expect, it } from 'vitest'
import { Card, Direction, PitTile, UPGRADE_CATALOG, UpgradeCard, type Tile } from '@/domain/game/index'
import { STARTING_ENERGY } from '@/domain/game/Player'
import { Deck } from '@/domain/game/Deck'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlayerSnapshot, programLeadingWith } from '../../fixtures.ts'

// A 6x3 board with the antenna at (0, 0) and a pit at (1, 1). The player's robot starts at
// (0, 1) facing east, closest to the antenna; a second robot waits far away at (5, 2).
function createGame() {
  const tiles: Tile[][] = createEmptyTileGrid(6, 3)
  tiles[1][1] = new PitTile()
  const board = createTestBoard(tiles, { x: Integer(0), y: Integer(0), angle: 0 }, [{ x: Integer(3), y: Integer(0) }])
  const cards = (['MOVE_1', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN', 'BACK_UP', 'MOVE_2'] as const)
    .map((instruction) => new Card(instruction.toLowerCase(), instruction))
  const mine = createTestPlayerSnapshot({ x: Integer(0), y: Integer(1) }, { direction: Direction.EAST, deck: new Deck(cards) })
  const theirs = createTestPlayerSnapshot({ x: Integer(5), y: Integer(2) }, {
    direction: Direction.NORTH, deck: new Deck(cards.map((card) => new Card(`other-${card.id}`, card.instruction))),
  })
  const game = createTestGame({ board, players: [mine, theirs] })
  const player = game.players.find(({ id }) => id === mine.playerId)!
  const other = { player: game.players.find(({ id }) => id === theirs.playerId)! }
  const recharge = new UpgradeCard('recharge-1', 'RECHARGE')
  player.addUpgrade(recharge)._unsafeUnwrap()
  const submit = (instruction: 'MOVE_1' | 'TURN_LEFT') => {
    game.submitProgram(player.id, programLeadingWith(player.hand, instruction).map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(other.player.id, programLeadingWith(other.player.hand, 'TURN_LEFT').map((card) => card.id))._unsafeUnwrap()
  }
  return { game, player, recharge, submit }
}

describe('Recharge', () => {
  it('gives three energy in the programming phase and is then discarded (p. 30)', () => {
    const { game, player, recharge } = createGame()
    player.gainEnergy(2)

    const used = game.useUpgrade(player.id, recharge.id)._unsafeUnwrap()

    expect(UPGRADE_CATALOG.RECHARGE.energy).toBe(3)
    expect(used).toEqual({ playerId: player.id, card: recharge, energy: 10 })
    expect(player.energy).toBe(10)
    expect(player.upgrades).toEqual([])
    expect(game.snapshot.upgradeShop?.discardPile).toEqual([{ id: recharge.id, upgrade: 'RECHARGE' }])
  })

  it('can be used once only', () => {
    const { game, player, recharge } = createGame()
    game.useUpgrade(player.id, recharge.id)._unsafeUnwrap()

    expect(game.useUpgrade(player.id, recharge.id)._unsafeUnwrapErr()).toBe('UPGRADE_NOT_OWNED')
    expect(player.energy).toBe(STARTING_ENERGY + UPGRADE_CATALOG.RECHARGE.energy)
  })

  it('can be used during the activation phase', () => {
    const { game, player, recharge, submit } = createGame()
    submit('TURN_LEFT')
    expect(game.lastActivePhase).toBe('activation')

    expect(game.useUpgrade(player.id, recharge.id).isOk()).toBe(true)
  })

  it('cannot be used by a robot that rebooted this round (p. 15)', () => {
    const { game, player, recharge, submit } = createGame()
    submit('MOVE_1')
    resolveRobotAction(game)
    // The fall cancelled this robot's round while the other robot still has registers to play.
    expect(game.lastActivePhase).toBe('activation')
    expect(game.useUpgrade(player.id, recharge.id)._unsafeUnwrapErr()).toBe('ROBOT_REBOOTED')
    expect(player.upgrades).toEqual([recharge])
  })

  it('rejects a card the player does not hold, a permanent upgrade, and an unknown player', () => {
    const { game, player } = createGame()
    const hoverUnit = new UpgradeCard('hover-1', 'HOVER_UNIT')
    player.addUpgrade(hoverUnit)._unsafeUnwrap()

    expect(game.useUpgrade(player.id, 'missing')._unsafeUnwrapErr()).toBe('UPGRADE_NOT_OWNED')
    expect(game.useUpgrade(player.id, hoverUnit.id)._unsafeUnwrapErr()).toBe('UPGRADE_NOT_OWNED')
    expect(game.useUpgrade('nobody', 'recharge-1')._unsafeUnwrapErr()).toBe('PLAYER_NOT_IN_GAME')
    expect(player.upgrades).toHaveLength(2)
  })

  it('is rejected while the game is paused', () => {
    const { game, player, recharge } = createGame()
    game.pause()._unsafeUnwrap()

    expect(game.useUpgrade(player.id, recharge.id)._unsafeUnwrapErr()).toBe('GAME_PAUSED')
    expect(player.energy).toBe(STARTING_ENERGY)
  })
})
