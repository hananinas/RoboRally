import { UpgradeShop } from '@/domain/game/UpgradeShop'
import type { DatabaseSync } from 'node:sqlite'
import type { Orientation } from '@robo-rally/game-events'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createGameRepository, type GameRepository, type StoredGame, type StoredSeat } from '@/infra/GameRepository'
import { EMPTY_MAP_ID, TEST_MAP_ID } from '../fixtures/boardLayouts.ts'
import { createMigratedDatabase } from '../migratedDatabaseHelper.ts'

type SeatOverrides = Partial<{
  username: string
  colorHex: string
  robotDesignId: string
  position: Readonly<{ x: number; y: number }>
  orientation: Orientation
  lastCheckpoint: number
  energy: number
}>

function seatFor(playerId: string, overrides: SeatOverrides = {}): StoredSeat {
  return {
    userId: `user-${playerId}`,
    username: overrides.username ?? `name-${playerId}`,
    colorHex: overrides.colorHex ?? '#e55f5f',
    robotDesignId: overrides.robotDesignId ?? 'tank',
    player: {
      playerId,
      position: overrides.position ?? { x: 1, y: 2 },
      orientation: overrides.orientation ?? 'NORTH',
      lastCheckpoint: overrides.lastCheckpoint ?? 0,
      upgrades: [],
      energy: overrides.energy ?? 5,
      hand: [{ id: `hand-${playerId}`, instruction: 'MOVE_1' }],
      deck: {
        drawPile: [{ id: `draw-${playerId}`, instruction: 'TURN_LEFT' }],
        discardPile: [{ id: `discard-${playerId}`, instruction: 'U_TURN' }],
      },
    },
  }
}

function gameOf(
  completedRounds: number,
  seats: readonly StoredSeat[],
  energyCubes: StoredGame['energyCubes'] = [{ x: 3, y: 4 }],
): StoredGame {
  return { id: 'game-1', name: 'Friday night', mapId: TEST_MAP_ID, completedRounds, seats, upgradeShop: UpgradeShop.withFullDeck().snapshot, energyCubes }
}

describe('GameRepository', () => {
  let database: DatabaseSync
  let closeDatabase: () => void
  let repository: GameRepository

  const red = seatFor('red', { position: { x: 3, y: 4 } })
  const blue = seatFor('blue', { colorHex: '#4d8deb', robotDesignId: 'fork-clamp' })

  beforeEach(() => {
    ({ database, close: closeDatabase } = createMigratedDatabase())
    repository = createGameRepository(database)
  })

  afterEach(() => closeDatabase())

  function gameRow() {
    return database.prepare('SELECT * FROM game WHERE id = ?').get('game-1')!
  }

  function seatRows() {
    return database.prepare('SELECT * FROM seat WHERE game_id = ? ORDER BY player_id').all('game-1')
  }

  function cardRows(playerId: string) {
    return database.prepare('SELECT card_id, instruction, pile FROM card WHERE player_id = ? ORDER BY card_id').all(playerId)
  }

  function saveFirstRound() {
    repository.saveRound(gameOf(0, [red, blue]))
  }

  it('round-trips damage cards in a saved game', () => {
    const seat = {
      ...red,
      player: {
        ...red.player,
        hand: [{ id: 'spam', instruction: 'SPAM' as const }],
        deck: {
          drawPile: [{ id: 'worm', instruction: 'WORM' as const }],
          discardPile: [{ id: 'virus', instruction: 'VIRUS' as const }],
        },
      },
    }
    const game = gameOf(1, [seat])
    repository.saveRound(game)
    expect(repository.loadGame(game.id)._unsafeUnwrap()).toEqual(game)
  })

  it('creates the game, a seat per player and every card', () => {
    saveFirstRound()

    expect(gameRow()).toMatchObject({
      name: 'Friday night',
      map_id: TEST_MAP_ID,
      status: 'in_progress',
      round_count: 0,
      finished_at: null,
      winner_player_id: null,
    })
    expect(seatRows()).toEqual([
      {
        player_id: 'blue', game_id: 'game-1', user_id: 'user-blue', username: 'name-blue',
        color_hex: '#4d8deb', robot_design_id: 'fork-clamp',
        position_x: 1, position_y: 2, orientation: 'NORTH', last_checkpoint: 0, left_at: null, energy: 5,
      },
      {
        player_id: 'red', game_id: 'game-1', user_id: 'user-red', username: 'name-red',
        color_hex: '#e55f5f', robot_design_id: 'tank',
        position_x: 3, position_y: 4, orientation: 'NORTH', last_checkpoint: 0, left_at: null, energy: 5,
      },
    ])
    expect(cardRows('red')).toEqual([
      { card_id: 'discard-red', instruction: 'U_TURN', pile: 'discard' },
      { card_id: 'draw-red', instruction: 'TURN_LEFT', pile: 'draw' },
      { card_id: 'hand-red', instruction: 'MOVE_1', pile: 'hand' },
    ])
  })

  it('moves the robot and the round count at a round boundary, leaving the seating frozen', () => {
    saveFirstRound()

    repository.saveRound(gameOf(3, [
      seatFor('red', {
        username: 'renamed', colorHex: '#4caf70', robotDesignId: 'fork-clamp',
        position: { x: 7, y: 8 }, orientation: 'WEST', lastCheckpoint: 2,
      }),
      blue,
    ]))

    expect(gameRow()).toMatchObject({ status: 'in_progress', round_count: 3 })
    expect(seatRows()[1]).toMatchObject({
      player_id: 'red',
      position_x: 7, position_y: 8, orientation: 'WEST', last_checkpoint: 2,
      username: 'name-red', color_hex: '#e55f5f', robot_design_id: 'tank',
    })
  })

  it('keeps each player energy and replaces the cubes left on the board every round', () => {
    repository.saveRound(gameOf(0, [red, blue], [{ x: 2, y: 1 }, { x: 3, y: 4 }]))

    repository.saveRound(gameOf(1, [seatFor('red', { energy: 7 }), blue], [{ x: 3, y: 4 }]))

    expect(seatRows().map(({ player_id, energy }) => [player_id, energy])).toEqual([['blue', 5], ['red', 7]])
    expect(database.prepare('SELECT game_id, x, y FROM energy_cube').all()).toEqual([{ game_id: 'game-1', x: 3, y: 4 }])
  })

  it('stores a Power Up card', () => {
    const powered = seatFor('red')
    repository.saveRound(gameOf(0, [{
      ...powered,
      player: { ...powered.player, hand: [{ id: 'hand-red', instruction: 'POWER_UP' }] },
    }]))

    expect(cardRows('red')).toContainEqual({ card_id: 'hand-red', instruction: 'POWER_UP', pile: 'hand' })
  })

  it('leaves the name, the map and the creation time to the first write', () => {
    saveFirstRound()
    const created = gameRow()

    repository.saveRound({ ...gameOf(1, [red, blue]), name: 'Renamed', mapId: EMPTY_MAP_ID })

    expect(gameRow()).toMatchObject({
      name: 'Friday night',
      map_id: TEST_MAP_ID,
      created_at: created.created_at,
    })
  })

  it('records the winner and the final state together', () => {
    saveFirstRound()

    repository.saveFinished(gameOf(7, [red, blue]), 'red')

    const row = gameRow()
    expect(row).toMatchObject({ status: 'finished', winner_player_id: 'red', round_count: 7 })
    expect(row.finished_at).toEqual(expect.any(Number))
  })

  it('marks an abandoned game ended with nobody winning', () => {
    saveFirstRound()

    repository.saveAbandoned('game-1')

    const row = gameRow()
    expect(row).toMatchObject({ status: 'abandoned', winner_player_id: null })
    expect(row.finished_at).toEqual(expect.any(Number))
  })

  it('keeps every stored row when a game is aborted', () => {
    saveFirstRound()
    const seats = seatRows()
    const cards = cardRows('red')

    repository.saveAborted('game-1')

    const row = gameRow()
    expect(row).toMatchObject({ status: 'aborted', winner_player_id: null })
    expect(row.finished_at).toEqual(expect.any(Number))
    expect(seatRows()).toEqual(seats)
    expect(cardRows('red')).toEqual(cards)
  })

  it('freezes a departed seat and takes its cards out of the game', () => {
    saveFirstRound()

    repository.markPlayerLeft('game-1', 'blue')
    repository.saveRound(gameOf(1, [seatFor('red', { position: { x: 5, y: 6 } })]))

    const rows = seatRows()
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ player_id: 'blue', position_x: 1, position_y: 2, left_at: expect.any(Number) })
    expect(rows[1]).toMatchObject({ player_id: 'red', position_x: 5, position_y: 6, left_at: null })
    expect(cardRows('blue')).toEqual([])
    expect(cardRows('red')).toHaveLength(3)
  })

  describe('loadGame', () => {
    const bySeat = (game: StoredGame) => ({
      ...game,
      seats: [...game.seats].sort((a, b) => a.player.playerId.localeCompare(b.player.playerId)),
    })

    it('stores the routine purchase and its programming card with the same id', () => {
      const stored = gameOf(1, [{
        ...red,
        player: {
          ...red.player,
          upgrades: [{ id: 'routine', upgrade: 'ENERGY_ROUTINE' }],
          hand: [{ id: 'routine', instruction: 'ENERGY_ROUTINE' }],
        },
      }])
      repository.saveRound(stored)
      expect(repository.loadGame(stored.id)._unsafeUnwrap()).toEqual(stored)
    })

    it('preserves ownership, card order and refill state across consecutive saves', () => {
      const hover = { id: 'h1', upgrade: 'HOVER_UNIT' } as const
      const recharge = { id: 'r1', upgrade: 'RECHARGE' } as const
      const stored: StoredGame = {
        ...gameOf(1, [blue, { ...red, player: { ...red.player, upgrades: [recharge, hover] } }]),
        upgradeShop: {
          replaceUnsold: false,
          cards: [{ id: 'r3', upgrade: 'RECHARGE' }, { id: 'h2', upgrade: 'HOVER_UNIT' }],
          drawPile: [{ id: 'h3', upgrade: 'HOVER_UNIT' }],
          discardPile: [{ id: 'r2', upgrade: 'RECHARGE' }],
        },
      }
      repository.saveRound(stored)
      expect(repository.loadGame(stored.id)._unsafeUnwrap()).toEqual(stored)

      const next = {
        ...stored, completedRounds: 2,
        seats: [blue, { ...red, player: { ...red.player, upgrades: [hover] } }],
        upgradeShop: {
          ...stored.upgradeShop, replaceUnsold: true,
          discardPile: [...stored.upgradeShop.discardPile, recharge],
        },
      }
      repository.saveRound(next)
      expect(repository.loadGame(next.id)._unsafeUnwrap()).toEqual(next)
    })

    it('only supplies a fresh deck for games saved before upgrades existed', () => {
      const empty = { replaceUnsold: false, cards: [], drawPile: [], discardPile: [] }
      repository.saveRound({ ...gameOf(2, [red]), upgradeShop: empty })
      expect(repository.loadGame('game-1')._unsafeUnwrap().upgradeShop).toEqual(empty)

      database.exec('UPDATE game SET replace_unsold = NULL')
      const legacy = repository.loadGame('game-1')._unsafeUnwrap()
      expect(legacy.seats[0].player.upgrades).toEqual([])
      expect(legacy.upgradeShop.drawPile).toHaveLength(UpgradeShop.withFullDeck().snapshot.drawPile.length)
    })

    it('returns every seat and pile exactly as it was stored', () => {
      const stored = gameOf(3, [red, blue])
      repository.saveRound(stored)

      const loaded = repository.loadGame('game-1')._unsafeUnwrap()

      expect(bySeat(loaded)).toEqual(bySeat(stored))
    })

    it('returns every player energy and the cubes left, with no cube once all are taken', () => {
      repository.saveRound(gameOf(2, [seatFor('red', { energy: 9 }), blue], [{ x: 8, y: 4 }, { x: 5, y: 2 }]))
      const loaded = repository.loadGame('game-1')._unsafeUnwrap()

      expect(loaded.seats.map(({ player }) => [player.playerId, player.energy])).toEqual([['blue', 5], ['red', 9]])
      expect(loaded.energyCubes).toEqual([{ x: 5, y: 2 }, { x: 8, y: 4 }])

      repository.saveRound(gameOf(3, [red, blue], []))
      expect(repository.loadGame('game-1')._unsafeUnwrap().energyCubes).toEqual([])
    })

    it('leaves a departed seat out of the rebuilt game', () => {
      repository.saveRound(gameOf(1, [red, blue]))

      repository.markPlayerLeft('game-1', 'blue')

      const loaded = repository.loadGame('game-1')._unsafeUnwrap()
      expect(loaded.seats.map((seat) => seat.player.playerId)).toEqual(['red'])
    })

    it('tells an unknown game apart from one that has ended', () => {
      repository.saveRound(gameOf(1, [red, blue]))
      repository.saveAbandoned('game-1')

      expect(repository.loadGame('no-such-game')._unsafeUnwrapErr()).toBe('GAME_NOT_FOUND')
      expect(repository.loadGame('game-1')._unsafeUnwrapErr()).toBe('GAME_ENDED')
    })
  })

  describe('requireSeat', () => {
    it('tells a held seat from a departed one', () => {
      saveFirstRound()

      repository.markPlayerLeft('game-1', 'blue')

      expect(repository.requireSeat('game-1', 'user-red').isOk()).toBe(true)
      expect(repository.requireSeat('game-1', 'user-blue')._unsafeUnwrapErr()).toBe('NO_LONGER_A_MEMBER')
    })

    it('refuses a stranger and an unknown game alike', () => {
      saveFirstRound()

      expect(repository.requireSeat('game-1', 'user-green')._unsafeUnwrapErr()).toBe('NOT_A_MEMBER')
      expect(repository.requireSeat('no-such-game', 'user-red')._unsafeUnwrapErr()).toBe('NOT_A_MEMBER')
    })

    it('still holds the seat once the game has ended', () => {
      saveFirstRound()

      repository.saveAbandoned('game-1')

      expect(repository.requireSeat('game-1', 'user-red').isOk()).toBe(true)
    })
  })

  it('stores every card exactly once, by identity, across the piles', () => {
    saveFirstRound()

    repository.saveRound(gameOf(1, [red, blue]))

    expect(cardRows('red')).toEqual([
      { card_id: 'discard-red', instruction: 'U_TURN', pile: 'discard' },
      { card_id: 'draw-red', instruction: 'TURN_LEFT', pile: 'draw' },
      { card_id: 'hand-red', instruction: 'MOVE_1', pile: 'hand' },
    ])
    expect(database.prepare('SELECT COUNT(*) AS total FROM card').get()!.total).toBe(6)
  })
})
