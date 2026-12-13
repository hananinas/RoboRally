import { describe, expect, it } from 'vitest'
import { DECK_INSTRUCTIONS, Game, HAND_SIZE, createBoard, createGame, type PlayerSnapshot } from '@/domain/game/index'
import { EMPTY_MAP_LAYOUT } from '../../fixtures/boardLayouts.ts'
import { resolveRobotAction } from '../../activationTestHelper.ts'
import { addTestPlayer } from '../../fixtures.ts'

function heldCardIds(player: PlayerSnapshot): Set<string> {
  return new Set([...player.hand, ...player.deck.drawPile, ...player.deck.discardPile].map((card) => card.id))
}

describe('Game.restore', () => {
  it('rebuilds a game that snapshots identically', () => {
    const board = createBoard(EMPTY_MAP_LAYOUT)
    const game = createGame(board, 'Snapshot game')
    const red = addTestPlayer(game)
    const blue = addTestPlayer(game)
    for (const player of [red, blue]) {
      game.submitProgram(player.id, player.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()
    }
    while (game.requirePhase('activation').isOk()) resolveRobotAction(game)
    const snapshot = game.snapshot
    expect(snapshot.completedRounds).toBe(1)

    const restored = Game.restore({
      id: game.id,
      name: game.name,
      board,
      completedRounds: snapshot.completedRounds,
      players: snapshot.players,
    })

    expect(restored.id).toBe(game.id)
    expect(restored.name).toBe(game.name)
    expect(restored.board).toBe(board)
    expect(restored.snapshot).toEqual(snapshot)
  })

  it('mints a new robot for every restored player', () => {
    const board = createBoard(EMPTY_MAP_LAYOUT)
    const game = createGame(board, 'Snapshot game')
    const original = addTestPlayer(game)

    const restored = Game.restore({
      id: game.id, name: game.name, board, completedRounds: 0, players: game.snapshot.players,
    })

    const [player] = restored.players
    expect(player.id).toBe(original.id)
    expect(player.robot.id).not.toBe(original.robot.id)
    expect(player.robot.direction).toBe(original.robot.direction)
    expect(restored.getRobotPosition(player.robot.id)).toEqual(game.getRobotPosition(original.robot.id))
  })
})

describe('Game.snapshot', () => {
  it('holds the same cards after a round as when they were dealt', () => {
    const game = createGame(createBoard(EMPTY_MAP_LAYOUT), 'Snapshot game')
    const red = addTestPlayer(game)
    const blue = addTestPlayer(game)

    const dealt = game.snapshot
    expect(dealt.completedRounds).toBe(0)
    expect(dealt.players.map((player) => player.playerId)).toEqual([red.id, blue.id])
    for (const player of dealt.players) {
      expect(player.hand).toHaveLength(HAND_SIZE)
      expect(heldCardIds(player).size).toBe(DECK_INSTRUCTIONS.length)
    }

    for (const player of [red, blue]) {
      game.submitProgram(player.id, player.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()
    }
    while (game.requirePhase('activation').isOk()) resolveRobotAction(game)

    const played = game.snapshot
    expect(played.completedRounds).toBe(1)
    expect(played.players.map(heldCardIds)).toEqual(dealt.players.map(heldCardIds))
  })

  it('refuses to describe a game while cards sit in registers', () => {
    const game = createGame(createBoard(EMPTY_MAP_LAYOUT), 'Snapshot game')
    const red = addTestPlayer(game)
    addTestPlayer(game)

    game.submitProgram(red.id, red.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()

    expect(() => game.snapshot).toThrow(/registers/)
  })
})
