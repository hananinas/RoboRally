import { randomUUID } from 'node:crypto'
import { resolveRobotAction } from '../../activationTestHelper.js'
import { Integer } from '@/numbers'
import { submitProgramSchema } from '@robo-rally/game-events'
import { describe, expect, it } from 'vitest'
import { Board, Direction, Game, createBoard, initialGame, type BoardLayout } from '@/domain/game/index'
import { EMPTY_MAP_LAYOUT, TEST_MAP_LAYOUT } from '../../fixtures/boardLayouts.ts'

function newGame(board: Board, playerCount: number): Game {
  return Game.fromSnapshot({
    id: randomUUID(), name: 'Test game', board, snapshot: initialGame(board, playerCount),
  })
}

// A real map with its start tiles replaced, so a robot can begin where the test needs it.
function gameStartingAt(layout: BoardLayout, start: readonly [x: number, y: number]): Game {
  return newGame(createBoard({ ...layout, startTiles: [start] }), 1)
}

describe('initial game', () => {
  it('includes both gear directions in the test map', () => {
    const game = newGame(createBoard(TEST_MAP_LAYOUT), 0)
    expect(game.board.getTile({ x: Integer(9), y: Integer(6) })).toMatchObject({ kind: 'GEAR', rotation: 'CLOCKWISE' })
    expect(game.board.getTile({ x: Integer(11), y: Integer(8) })).toMatchObject({ kind: 'GEAR', rotation: 'COUNTERCLOCKWISE' })
  })

  it.each([
    { mapName: 'empty-map', layout: EMPTY_MAP_LAYOUT, closest: { x: 3, y: 3 } },
    { mapName: 'test-map', layout: TEST_MAP_LAYOUT, closest: { x: 2, y: 6 } },
  ] as const)('reboots on the closest reboot tile after falling off $mapName', ({ layout, closest }) => {
    const game = gameStartingAt(layout, [0, 0])
    const player = game.players[0]!
    game.submitProgram(player.id, player.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).action.position).toEqual(closest)
    expect(player.robot.direction).toBe(Direction.NORTH)
    expect(game.getRobotPosition(player.robot.id)).toEqual(closest)
  })

  it('uses the closest map reboot tile when a robot enters a test pit', () => {
    const game = gameStartingAt(TEST_MAP_LAYOUT, [5, 11])
    const player = game.players[0]!
    game.submitProgram(player.id, player.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).action.position).toEqual({ x: 10, y: 10 })
    expect(player.robot.direction).toBe(Direction.NORTH)
  })

  it('creates a programming-phase game on the map-sized board with no players', () => {
    const game = newGame(createBoard(TEST_MAP_LAYOUT), 0)

    expect(game.players).toEqual([])
    expect(game.lastActivePhase).toBe('programming')
  })

  it('creates players with unique ids, a north-facing robot, and card ids the submit-program schema accepts', () => {
    const game = newGame(createBoard(TEST_MAP_LAYOUT), 2)
    const [first, second] = game.players
    const cardIds = first!.hand.map((card) => card.id)

    expect(first!.id).not.toBe(second!.id)
    expect(first!.robot.id).not.toBe(second!.robot.id)
    expect(first!.robot.direction).toBe(Direction.NORTH)
    expect(first!.hand).toHaveLength(9)
    expect(new Set(cardIds).size).toBe(9)
    expect(submitProgramSchema.parse({
      cardIds: cardIds.slice(0, 5),
    })).toMatchObject({ cardIds: cardIds.slice(0, 5) })
  })

  it('starts every player with five energy and every energy tile with its cube', () => {
    const board = createBoard({ ...TEST_MAP_LAYOUT, energySpaces: [[1, 2], [4, 1]] })
    const snapshot = initialGame(board, 2)

    expect(snapshot.players.map((player) => player.energy)).toEqual([5, 5])
    expect(snapshot.energyCubes).toEqual([{ x: 4, y: 1 }, { x: 1, y: 2 }])
  })

  it('gives each player a hand with distinct card ids', () => {
    const game = newGame(createBoard(TEST_MAP_LAYOUT), 2)
    const [first, second] = game.players

    expect(second!.hand.every((card) => !first!.hand.some((other) => other.id === card.id))).toBe(true)
  })

  it('seats players on the start tiles in map order', () => {
    const game = newGame(createBoard(TEST_MAP_LAYOUT), 3)

    const positions = game.players.map((player) => game.getRobotPosition(player.robot.id))
    expect(positions).toEqual([{ x: 8, y: 7 }, { x: 3, y: 8 }, { x: 10, y: 13 }])
  })

  it('gives six players six different starting tiles and has no tile for a seventh', () => {
    const board = createBoard(TEST_MAP_LAYOUT)
    const game = newGame(board, 6)

    const starts = game.players.map((player) => game.getRobotPosition(player.robot.id))
    expect(new Set(starts.map(({ x, y }) => `${x},${y}`))).toEqual(
      new Set(TEST_MAP_LAYOUT.startTiles.map(([x, y]) => `${x},${y}`)),
    )
    expect(() => initialGame(board, 7)).toThrow(RangeError)
  })

  it('keeps game state separate when two games share a board', () => {
    const board = createBoard(TEST_MAP_LAYOUT)
    const first = newGame(board, 1)
    const second = newGame(board, 0)
    const player = first.players[0]!

    expect(first).not.toBe(second)
    expect(first.board).toBe(second.board)
    expect(first.players).toEqual([player])
    expect(second.players).toEqual([])
    expect(() => second.getRobotPosition(player.robot.id)).toThrow()
  })
})
