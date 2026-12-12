import { completeUpgrade, resolveRobotAction } from '../../activationTestHelper.ts'
import type { Instruction } from '@robo-rally/game-events'
import { describe, expect, it } from 'vitest'
import { Direction, EmptyTile, Card } from '@/domain/game/index'
import { Deck } from '@/domain/game/Deck'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlacement, instructionsOf } from '../../fixtures.ts'

function createGame(deck: Card[]) {
  const board = createTestBoard(createEmptyTileGrid(3, 3), { x: Integer(0), y: Integer(0), angle: Math.PI / 2 }, { x: Integer(0), y: Integer(2) })
  const placement = createTestPlacement({ x: Integer(1), y: Integer(1) }, {
    id: 'robot-1', direction: Direction.EAST, deck: new Deck(deck),
  })
  const { player } = placement
  const robot = player.robot
  const game = createTestGame({ board, players: [placement], deck: instructionsOf(deck) })
  return { board, robot, player, game }
}

describe('Game activation loop', () => {
  it('resolves robot actions and register-end steps across five registers', () => {
    const deck = Array.from({ length: 5 }, (_, index) => new Card(`left-${index}`, 'TURN_LEFT'))
    const { robot, player, game } = createGame(deck)
    expect(() => resolveRobotAction(game)).toThrow()
    game.submitProgram(player.id, deck.map((card) => card.id))

    const directions = [
      Direction.NORTH,
      Direction.WEST,
      Direction.SOUTH,
      Direction.EAST,
      Direction.NORTH,
    ]
    for (let registerIndex = 0; registerIndex < 5; registerIndex++) {
      const result = resolveRobotAction(game)
      expect(result).toEqual({
        playerId: player.id,
        registerIndex,
        pushedRobots: [],
        reboots: [],
        action: {
          robotId: robot.id,
          card: deck[registerIndex],
          resolvedInstruction: 'TURN_LEFT',
          position: { x: 1, y: 1 },
          direction: directions[registerIndex],
        },
        roundConcluded: registerIndex === 4,
        declaredWinner: null,
        programmingStarted: false,
      })
      expect(game.currentRegister).toBe(registerIndex === 4 ? 0 : registerIndex + 1)
      expect(game.lastActivePhase).toBe(registerIndex === 4 ? 'upgrade' : 'activation')
    }

    expect(player.registers.slots).toEqual([null, null, null, null, null])
    completeUpgrade(game)
    expect(player.hand).toEqual(deck)
    expect(() => resolveRobotAction(game)).toThrow()

    game.submitProgram(player.id, deck.map((card) => card.id))
    expect(resolveRobotAction(game)).toMatchObject({ registerIndex: 0 })
    expect(robot.direction).toBe(Direction.WEST)
  })

  it('counts a round once its fifth register has resolved', () => {
    const deck = Array.from({ length: 5 }, (_, index) => new Card(`left-${index}`, 'TURN_LEFT'))
    const { player, game } = createGame(deck)
    expect(game.completedRounds).toBe(0)

    for (const round of [1, 2]) {
      game.submitProgram(player.id, deck.map((card) => card.id))
      for (let register = 0; register < 4; register++) {
        resolveRobotAction(game)
        expect(game.completedRounds).toBe(round - 1)
      }
      resolveRobotAction(game)
      expect(game.completedRounds).toBe(round)
      completeUpgrade(game)
    }
  })

  it('interprets movement through Board using the direction after a turn', () => {
    const deck: Card[] = [
      new Card('left-1', 'TURN_LEFT'),
      new Card('move-1', 'MOVE_1'),
      new Card('left-2', 'TURN_LEFT'),
      new Card('left-3', 'TURN_LEFT'),
      new Card('left-4', 'TURN_LEFT'),
    ]
    const { player, game } = createGame(deck)
    game.submitProgram(player.id, deck.map((card) => card.id))

    resolveRobotAction(game)
    const result = resolveRobotAction(game)

    expect(result.action.position).toEqual({ x: 1, y: 0 })
    expect(game.getRobotPosition('robot-1')).toEqual({ x: 1, y: 0 })
    expect(result.action.card).toBe(deck[1])
    expect(result.action.direction).toBe(Direction.NORTH)
    expect(resolveRobotAction(game).action.direction).toBe(Direction.WEST)
  })

  it('reports the position reached by movement', () => {
    const deck = Array.from({ length: 5 }, (_, index) => new Card(`move-${index}`, 'MOVE_1'))
    const { player, game } = createGame(deck)
    game.submitProgram(player.id, deck.map((card) => card.id))

    const result = resolveRobotAction(game)

    expect(result.action.position).toEqual({ x: 2, y: 1 })
    expect(game.getRobotPosition('robot-1')).toEqual({ x: 2, y: 1 })
  })
})

function resolveCard(instruction: Instruction, direction: Direction, tiles: EmptyTile[][]) {
  const board = createTestBoard(tiles, { x: Integer(3), y: Integer(0), angle: Math.PI / 2 }, { x: Integer(0), y: Integer(0) })
  const cards = Array.from({ length: 5 }, (_, index) => new Card(`card-${index}`, instruction))
  const placement = createTestPlacement({ x: Integer(3), y: Integer(3) }, { direction, deck: new Deck(cards) })
  const { player } = placement
  const game = createTestGame({ board, players: [placement], deck: instructionsOf(cards) })
  game.submitProgram(player.id, cards.map((card) => card.id))
  return resolveRobotAction(game).action
}

function tiles() {
  return Array.from({ length: 7 }, () => Array.from({ length: 7 }, () => new EmptyTile()))
}

describe('programming card effects', () => {
  it.each([
    ['MOVE_1', 4], ['MOVE_2', 5], ['MOVE_3', 6], ['BACK_UP', 2],
  ] as const)('executes %s without changing facing', (instruction, x) => {
    const action = resolveCard(instruction, Direction.EAST, tiles())
    expect(action.position).toEqual({ x, y: 3 })
    expect(action.direction).toBe(Direction.EAST)
  })

  it.each(['MOVE_2', 'MOVE_3'] as const)('stops %s at walls and reboots at edges', (instruction) => {
    for (const distance of [0, 1]) {
      const grid = tiles()
      grid[3][3 + distance] = new EmptyTile([Direction.EAST])
      expect(resolveCard(instruction, Direction.EAST, grid).position).toEqual({ x: 3 + distance, y: 3 })
      expect(resolveCard(instruction, Direction.EAST, tiles().map(row => row.slice(0, 4 + distance))).position)
        .toEqual({ x: 0, y: 0 })
    }
  })

  it('blocks backing up without changing facing', () => {
    const grid = tiles()
    grid[3][3] = new EmptyTile([Direction.WEST])
    const action = resolveCard('BACK_UP', Direction.EAST, grid)
    expect(action.position).toEqual({ x: 3, y: 3 })
    expect(action.direction).toBe(Direction.EAST)
  })

  it.each([
    ['TURN_LEFT', [Direction.WEST, Direction.SOUTH, Direction.EAST, Direction.NORTH]],
    ['TURN_RIGHT', [Direction.EAST, Direction.NORTH, Direction.WEST, Direction.SOUTH]],
    ['U_TURN', [Direction.SOUTH, Direction.EAST, Direction.NORTH, Direction.WEST]],
  ] as const)('executes %s from every direction on the same tile', (instruction, expected) => {
    for (const [index, direction] of [Direction.NORTH, Direction.WEST, Direction.SOUTH, Direction.EAST].entries()) {
      const action = resolveCard(instruction, direction, tiles())
      expect(action.direction).toBe(expected[index])
      expect(action.position).toEqual({ x: 3, y: 3 })
    }
  })
})
