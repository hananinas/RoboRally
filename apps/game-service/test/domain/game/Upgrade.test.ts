import { resolveRobotAction } from '../../activationTestHelper.js'
import { describe, expect, it } from 'vitest'
import { Card, Deck, Direction, EmptyTile, HAND_SIZE } from '@/domain/game/index.ts'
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

  it('abandons the game when every remaining player has left the upgrade phase', () => {
    const { game, players } = createTwoPlayerGame()
    playRound(game, players)

    game.removePlayer(players[0].id)
    expect(game.lastActivePhase).toBe('upgrade')
    game.removePlayer(players[1].id)
    expect(game.players).toEqual([])
    expect(game.abandoned).toBe(true)
    expect(game.lastActivePhase).toBe('upgrade')
    expect(game.completedRounds).toBe(1)
  })

  it('abandons the game rather than concluding a round nobody is seated for', () => {
    const { game, players } = createTwoPlayerGame()
    for (const player of players) {
      game.submitProgram(player.id, player.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()
    }
    game.removePlayer(players[0].id)
    const { roundConcluded, programmingStarted } = game.removePlayer(players[1].id)

    expect(roundConcluded).toBe(false)
    expect(programmingStarted).toBe(false)
    expect(game.abandoned).toBe(true)
    expect(game.completedRounds).toBe(0)
  })

  it('reports the programming start from the done mark that ends the upgrade phase', () => {
    const { game, players } = createTwoPlayerGame()
    playRound(game, players)

    expect(game.markUpgradeDone(players[0].id)._unsafeUnwrap()).toEqual({
      roundConcluded: false, declaredWinner: null, programmingStarted: false,
    })
    expect(game.markUpgradeDone(players[1].id)._unsafeUnwrap()).toEqual({
      roundConcluded: false, declaredWinner: null, programmingStarted: true,
    })
  })

  it('reports the programming start from the round that ends with nobody left to upgrade', () => {
    const { game, players } = createTwoPlayerGame()
    playRound(game, players)
    game.markUpgradeDone(players[0].id)._unsafeUnwrap()

    expect(game.removePlayer(players[1].id).programmingStarted).toBe(true)
    expect(game.removePlayer(players[0].id).programmingStarted).toBe(false)
    expect(game.players).toEqual([])
  })

  it('snapshots empty hands during the upgrade phase and dealt hands after it', () => {
    const { game, players } = createTwoPlayerGame()
    playRound(game, players)
    expect(game.snapshot.players.map((player) => player.hand)).toEqual([[], []])
    expect(game.snapshot.completedRounds).toBe(1)

    for (const player of players) game.markUpgradeDone(player.id)._unsafeUnwrap()
    expect(game.snapshot.players.map((player) => player.hand.length)).toEqual([HAND_SIZE, HAND_SIZE])
  })

  it('does not enter the upgrade phase when the last register wins the game', () => {
    const cards = [...Array.from({ length: 4 }, (_, index) => new Card(`left-${index}`, 'TURN_LEFT')), new Card('move', 'MOVE_1')]
    const board = createTestBoard([
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
      [new EmptyTile(), new EmptyTile([], 1), new EmptyTile()],
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], { x: Integer(0), y: Integer(0), angle: 0 }, { x: Integer(2), y: Integer(0) })
    const placement = createTestPlacement({ x: Integer(1), y: Integer(2) }, { direction: Direction.NORTH, deck: new Deck(cards) })
    const game = createTestGame({ board, players: [placement], deck: instructionsOf(cards) })
    const { player } = placement
    game.submitProgram(player.id, cards.map((card) => card.id))._unsafeUnwrap()

    let declaredWinner: string | null = null
    let roundConcluded = false
    for (let register = 0; register < 5; register++) {
      const result = resolveRobotAction(game)
      roundConcluded ||= result.roundConcluded
      declaredWinner ??= result.declaredWinner
    }

    expect(declaredWinner).toBe(player.id)
    expect(roundConcluded).toBe(false)
    expect(game.winner).toBe(player.id)
    expect(game.markUpgradeDone(player.id)._unsafeUnwrapErr()).toBe('GAME_FINISHED')
  })
})
