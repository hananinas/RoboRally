import { completeUpgrade, resolveRobotAction } from '../../activationTestHelper.ts'
import { describe, expect, it } from 'vitest'
import type { Instruction } from '@robo-rally/game-events'
import { Card, Direction, EmptyTile, type Position } from '@/domain/game/index'
import { Deck } from '@/domain/game/Deck'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlayerSnapshot } from '../../fixtures.ts'

function createGame(
  instruction: Instruction = 'MOVE_3',
  start: Position = { x: Integer(3), y: Integer(2) },
  walls: readonly Direction[] = [],
) {
  const tiles = createEmptyTileGrid(5, 5)
  tiles[start.y][start.x] = new EmptyTile(walls)
  tiles[1][1] = new EmptyTile([], 1)
  tiles[4][0] = new EmptyTile([], 2)
  const reboot = { x: Integer(1), y: Integer(2) }
  const board = createTestBoard(tiles, { x: Integer(0), y: Integer(0), angle: 0 }, reboot, [start])
  const direction = instruction === 'BACK_UP' ? Direction.WEST : Direction.EAST
  const instructions: Instruction[] = [instruction, 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN', 'MOVE_1']
  const program = instructions.map((instr, index) => new Card(`card-${index}`, instr))
  const placement = createTestPlayerSnapshot(start, { direction, deck: new Deck(program) })
  const game = createTestGame({ board, players: [placement] })
  const [player] = game.players
  const robot = player!.robot
  return { robot, player: player!, program, reboot, game }
}

const edges = [
  { direction: Direction.NORTH, start: { x: Integer(2), y: Integer(0) } },
  { direction: Direction.EAST, start: { x: Integer(4), y: Integer(2) } },
  { direction: Direction.SOUTH, start: { x: Integer(2), y: Integer(4) } },
  { direction: Direction.WEST, start: { x: Integer(0), y: Integer(2) } },
]

describe('board-edge falls', () => {
  it.each(edges)('reboots immediately after falling off the $direction edge', ({ direction, start }) => {
    const { robot, player, program, reboot, game } = createGame('MOVE_3', start)
    robot.turn([Direction.EAST, Direction.NORTH, Direction.WEST, Direction.SOUTH].indexOf(direction))
    game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()

    const result = resolveRobotAction(game)

    expect(result.action.position).toEqual(reboot)
    expect(game.getRobotPosition(robot.id)).toEqual(reboot)
    expect(player.registers.slots).toEqual([null, null, null, null, null])
    expect(game.lastActivePhase).toBe('upgrade')
    completeUpgrade(game)
    expect(player.hand).toEqual(expect.arrayContaining([...program]))
    expect(game.lastActivePhase).toBe('programming')
    expect(game.currentRegister).toBe(0)
  })

  it.each(edges)('does not fall through a wall on the $direction edge', ({ direction, start }) => {
    const { robot, player, program, game } = createGame('MOVE_3', start, [direction])
    robot.turn([Direction.EAST, Direction.NORTH, Direction.WEST, Direction.SOUTH].indexOf(direction))
    game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()

    resolveRobotAction(game)

    expect(game.getRobotPosition(robot.id)).toEqual(start)
  })

  it.each([
    { instruction: 'MOVE_1', x: 4 },
    { instruction: 'MOVE_2', x: 3 },
    { instruction: 'MOVE_2', x: 4 },
    { instruction: 'MOVE_3', x: 2 },
    { instruction: 'MOVE_3', x: 3 },
    { instruction: 'MOVE_3', x: 4 },
    { instruction: 'BACK_UP', x: 4 },
  ] as const)('reboots during $instruction from column $x and cancels the rest of the round', ({ instruction, x }) => {
    const start = { x: Integer(x), y: Integer(2) }
    const { robot, player, program, reboot, game } = createGame(instruction, start)
    const direction = robot.direction
    game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()

    const result = resolveRobotAction(game)

    expect(result).toMatchObject({
      registerIndex: 0,
      pushedRobots: [],
      action: { robotId: robot.id, card: program[0], position: reboot, direction },
      roundConcluded: true,
    })
    expect(game.getRobotPosition(robot.id)).toEqual(reboot)
    expect(robot.direction).toBe(direction)
    expect(player.registers.slots).toEqual([null, null, null, null, null])
    expect(game.lastActivePhase).toBe('upgrade')
    completeUpgrade(game)
    expect(player.hand.filter((card) => card.instruction === 'SPAM')).toHaveLength(2)
    expect(player.hand).toHaveLength(program.length + 2)
    expect(player.hand).toEqual(expect.arrayContaining([...program]))
    expect(player.lastCheckpoint).toBe(0)
    expect(game.currentRegister).toBe(0)
    expect(game.lastActivePhase).toBe('programming')
    expect(() => game.executeNextStep()).toThrow()
  })

  it('can reboot onto the only safe square after vacating it', () => {
    const reboot = { x: Integer(0), y: Integer(0) }
    const board = createTestBoard([[new EmptyTile(), new EmptyTile()]], { x: Integer(1), y: Integer(0), angle: 0 }, reboot)
    const program = Array.from({ length: 5 }, (_, index) => new Card(`card-${index}`, 'MOVE_3'))
    const snapshot = createTestPlayerSnapshot(reboot, { direction: Direction.WEST, deck: new Deck(program) })
    const game = createTestGame({ board, players: [snapshot] })
    const player = game.players[0]!
    const robot = player.robot
    game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()

    const result = resolveRobotAction(game)
    expect(result.action.position).toEqual(reboot)
    expect(result.roundConcluded).toBe(true)
    expect(game.getRobotPosition(robot.id)).toEqual(reboot)
    expect(robot.direction).toBe(Direction.WEST)
    expect(player.registers.slots).toEqual([null, null, null, null, null])
    expect(game.lastActivePhase).toBe('upgrade')
    expect(() => game.executeNextStep()).toThrow()
  })
})
