import { resolveRobotAction } from '../../activationTestHelper.js'
import { describe, expect, it } from 'vitest'
import { Card, Deck, Direction, HAND_SIZE } from '@/domain/game/index.ts'
import type { Game, Player } from '@/domain/game/index.ts'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlacement, instructionsOf } from '../../fixtures.ts'

function createTwoPlayerGame() {
  const deck = Array.from({ length: 20 }, (_, index) => new Card(`left-${index}`, 'TURN_LEFT'))
  const antenna = { x: Integer(4), y: Integer(4), angle: Math.PI / 2 }
  const board = createTestBoard(createEmptyTileGrid(9, 9), antenna, { x: Integer(0), y: Integer(0) })
  const placements = [{ x: Integer(4), y: Integer(5) }, { x: Integer(5), y: Integer(4) }].map((position) =>
    createTestPlacement(position, { direction: Direction.EAST, deck: new Deck(deck) }))
  const game = createTestGame({ board, players: placements, deck: instructionsOf(deck) })
  return { game, players: placements.map(({ player }) => player) }
}

function playRound(game: Game, players: readonly Player[]): void {
  for (const player of players) {
    game.submitProgram(player.id, player.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()
  }
  while (!resolveRobotAction(game).roundConcluded) { /* resolve every register */ }
}

describe('Game upgrade phase', () => {
  it('enters the upgrade phase after a round instead of dealing the next hand', () => {
    const { game, players } = createTwoPlayerGame()
    playRound(game, players)

    expect(game.lastActivePhase).toBe('upgrade')
    expect(game.currentRegister).toBe(0)
    for (const player of players) {
      expect(player.hand).toEqual([])
      expect(game.hasMarkedUpgradeDone(player.id)).toBe(false)
      expect(game.hasSubmittedProgram(player.id)).toBe(false)
    }
  })

  it('requires the upgrade phase to mark a player done', () => {
    const { game, players } = createTwoPlayerGame()
    expect(game.markUpgradeDone(players[0].id)._unsafeUnwrapErr()).toBe('WRONG_PHASE')
    expect(game.hasMarkedUpgradeDone(players[0].id)).toBe(false)
  })

  it('rejects a repeated done and an unknown player', () => {
    const { game, players } = createTwoPlayerGame()
    playRound(game, players)

    game.markUpgradeDone(players[0].id)._unsafeUnwrap()
    expect(game.markUpgradeDone(players[0].id)._unsafeUnwrapErr()).toBe('ALREADY_DONE')
    expect(game.markUpgradeDone('unknown')._unsafeUnwrapErr()).toBe('PLAYER_NOT_IN_GAME')
    expect(game.lastActivePhase).toBe('upgrade')
  })

  it('reports a paused upgrade phase', () => {
    const { game, players } = createTwoPlayerGame()
    playRound(game, players)
    game.pause()._unsafeUnwrap()

    expect(game.markUpgradeDone(players[0].id)._unsafeUnwrapErr()).toBe('GAME_PAUSED')
    expect(game.lastActivePhase).toBe('upgrade')
  })

  it('deals new hands and enters programming only once every player is done', () => {
    const { game, players } = createTwoPlayerGame()
    playRound(game, players)

    game.markUpgradeDone(players[0].id)._unsafeUnwrap()
    expect(game.hasMarkedUpgradeDone(players[0].id)).toBe(true)
    expect(game.lastActivePhase).toBe('upgrade')
    expect(players[1].hand).toEqual([])

    game.markUpgradeDone(players[1].id)._unsafeUnwrap()
    expect(game.lastActivePhase).toBe('programming')
    for (const player of players) {
      expect(player.hand).toHaveLength(HAND_SIZE)
      expect(player.registers.slots).toEqual([null, null, null, null, null])
      expect(game.hasMarkedUpgradeDone(player.id)).toBe(false)
    }
  })

  it('completes the barrier when the only player still upgrading leaves', () => {
    const { game, players } = createTwoPlayerGame()
    playRound(game, players)
    game.markUpgradeDone(players[0].id)._unsafeUnwrap()

    game.removePlayer(players[1].id)
    expect(game.lastActivePhase).toBe('programming')
    expect(players[0].hand).toHaveLength(HAND_SIZE)
  })

  it('completes the barrier on resume when a departure left every remaining player done', () => {
    const { game, players } = createTwoPlayerGame()
    playRound(game, players)
    game.markUpgradeDone(players[0].id)._unsafeUnwrap()
    game.pause()._unsafeUnwrap()

    game.removePlayer(players[1].id)
    expect(game.lastActivePhase).toBe('upgrade')
    game.resume()._unsafeUnwrap()
    expect(game.lastActivePhase).toBe('programming')
    expect(players[0].hand).toHaveLength(HAND_SIZE)
  })

  it('drops pending done marks when the game is aborted', () => {
    const { game, players } = createTwoPlayerGame()
    playRound(game, players)
    game.markUpgradeDone(players[0].id)._unsafeUnwrap()

    game.abort()._unsafeUnwrap()
    expect(game.hasMarkedUpgradeDone(players[0].id)).toBe(false)
    expect(game.markUpgradeDone(players[1].id)._unsafeUnwrapErr()).toBe('GAME_ABORTED')
  })
})
