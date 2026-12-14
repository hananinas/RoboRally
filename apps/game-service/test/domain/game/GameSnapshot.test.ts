import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { Board, DECK_INSTRUCTIONS, Game, HAND_SIZE, createBoard, initialGame, type PlayerSnapshot } from '@/domain/game/index'
import { EMPTY_MAP_LAYOUT } from '../../fixtures/boardLayouts.ts'
import { resolveRobotAction } from '../../activationTestHelper.ts'

function heldCardIds(player: PlayerSnapshot): Set<string> {
  return new Set([...player.deck.drawPile, ...player.deck.discardPile].map((card) => card.id))
}

function newGame(board: Board, playerCount: number): Game {
  return Game.fromSnapshot({
    id: randomUUID(), name: 'Snapshot game', board, snapshot: initialGame(board, playerCount),
  })
}

function playOneRound(game: Game): void {
  for (const player of game.players) {
    game.submitProgram(player.id, player.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()
  }
  while (game.requirePhase('activation').isOk()) resolveRobotAction(game)
}

describe('Game.fromSnapshot', () => {
  it('rebuilds a game holding the same cards, dealt into a fresh hand', () => {
    const board = createBoard(EMPTY_MAP_LAYOUT)
    const game = newGame(board, 2)
    playOneRound(game)
    const snapshot = game.snapshot
    expect(snapshot.completedRounds).toBe(1)

    const restored = Game.fromSnapshot({ id: game.id, name: game.name, board, snapshot })

    expect(restored.id).toBe(game.id)
    expect(restored.name).toBe(game.name)
    expect(restored.board).toBe(board)
    expect(restored.snapshot.completedRounds).toBe(snapshot.completedRounds)
    expect(restored.snapshot.players.map(heldCardIds)).toEqual(snapshot.players.map(heldCardIds))
    for (const player of restored.players) expect(player.hand).toHaveLength(HAND_SIZE)
  })

  it('rebuilds a game its players can go on playing', () => {
    const board = createBoard(EMPTY_MAP_LAYOUT)
    const game = newGame(board, 2)
    playOneRound(game)
    for (const player of game.players) game.markUpgradeDone(player.id)._unsafeUnwrap()

    const restored = Game.fromSnapshot({ id: game.id, name: game.name, board, snapshot: game.snapshot })

    expect(restored.requirePhase('programming').isOk()).toBe(true)
    for (const player of restored.players) {
      expect(player.hand).toHaveLength(HAND_SIZE)
      restored.submitProgram(player.id, player.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()
    }
    expect(restored.requirePhase('activation').isOk()).toBe(true)
  })

  it('mints a new robot for every restored player', () => {
    const board = createBoard(EMPTY_MAP_LAYOUT)
    const game = newGame(board, 1)
    const [original] = game.players

    const restored = Game.fromSnapshot({ id: game.id, name: game.name, board, snapshot: game.snapshot })

    const [player] = restored.players
    expect(player!.id).toBe(original!.id)
    expect(player!.robot.id).not.toBe(original!.robot.id)
    expect(player!.robot.direction).toBe(original!.robot.direction)
    expect(restored.getRobotPosition(player!.robot.id)).toEqual(game.getRobotPosition(original!.robot.id))
  })
})

describe('Game.snapshot', () => {
  it('holds the same cards after a round as when they were dealt', () => {
    const game = newGame(createBoard(EMPTY_MAP_LAYOUT), 2)

    const dealt = game.snapshot
    expect(dealt.completedRounds).toBe(0)
    expect(dealt.players.map((player) => player.playerId)).toEqual(game.players.map((player) => player.id))
    for (const player of game.players) expect(player.hand).toHaveLength(HAND_SIZE)
    for (const player of dealt.players) expect(heldCardIds(player).size).toBe(DECK_INSTRUCTIONS.length)

    playOneRound(game)

    const played = game.snapshot
    expect(played.completedRounds).toBe(1)
    expect(played.players.map(heldCardIds)).toEqual(dealt.players.map(heldCardIds))
  })

  it('refuses to describe a game while cards sit in registers', () => {
    const game = newGame(createBoard(EMPTY_MAP_LAYOUT), 2)
    const [red] = game.players

    game.submitProgram(red!.id, red!.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()

    expect(() => game.snapshot).toThrow(/registers/)
  })
})
