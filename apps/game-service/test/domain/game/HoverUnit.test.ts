import { resolveRobotAction } from '../../activationTestHelper.js'
import { Integer } from '@/numbers'
import { describe, expect, it } from 'vitest'
import type { Instruction } from '@robo-rally/game-events'
import { Card, Direction, EmptyTile, PitTile, UpgradeCard, type Tile } from '@/domain/game/index'
import { Deck } from '@/domain/game/Deck'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlayerSnapshot, programLeadingWith } from '../../fixtures.ts'

const REBOOT_TILE = { x: Integer(0), y: Integer(2) }

// A 6x3 board: the robot starts at (0, 1) facing east, with pits on row 1 at the given columns.
function createGame({ pits, walls = [], hover = true, blockers = [] }: {
  pits: readonly number[]
  walls?: readonly { x: number; direction: Direction }[]
  hover?: boolean
  blockers?: readonly number[]
}) {
  const tiles: Tile[][] = createEmptyTileGrid(6, 3)
  for (const x of pits) tiles[1][x] = new PitTile()
  for (const { x, direction } of walls) tiles[1][x] = pits.includes(x) ? new PitTile([direction]) : new EmptyTile([direction])
  const board = createTestBoard(tiles, { x: Integer(5), y: Integer(0), angle: Math.PI / 2 }, [REBOOT_TILE])
  const cards = (['MOVE_1', 'MOVE_2', 'MOVE_3', 'BACK_UP', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN'] as const satisfies Instruction[])
    .map((instruction) => new Card(instruction.toLowerCase(), instruction))
  const mover = createTestPlayerSnapshot({ x: Integer(0), y: Integer(1) }, { direction: Direction.EAST, deck: new Deck(cards) })
  // Other robots on row 1 that only turn, so they never move out of the way.
  const others = blockers.map((x) => createTestPlayerSnapshot({ x: Integer(x), y: Integer(1) }, {
    direction: Direction.NORTH, deck: new Deck(cards.map((card) => new Card(`blocker-${x}-${card.id}`, card.instruction))),
  }))
  const game = createTestGame({ board, players: [mover, ...others] })
  const player = game.players.find(({ id }) => id === mover.playerId)!
  if (hover) player.buyUpgrade(new UpgradeCard('hover-1', 'HOVER_UNIT'))._unsafeUnwrap()
  const play = (instruction: Instruction) => {
    for (const other of game.players) {
      const program = programLeadingWith(other.hand, other === player ? instruction : 'TURN_LEFT')
      game.submitProgram(other.id, program.map((card) => card.id))._unsafeUnwrap()
    }
    // Robots closer to the antenna act first; resolve until this robot has acted.
    for (;;) {
      const result = resolveRobotAction(game)
      if (result.action.robotId === player.robot.id) return result
    }
  }
  return { game, player, robot: player.robot, play }
}

describe('Hover Unit', () => {
  it('passes over a pit in the middle of its move', () => {
    const { game, robot, play } = createGame({ pits: [1] })

    const result = play('MOVE_2')

    expect(result.reboots).toEqual([])
    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(2), y: Integer(1) })
  })

  it('passes over several pits in a row', () => {
    const { game, robot, play } = createGame({ pits: [1, 2] })

    play('MOVE_3')

    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(3), y: Integer(1) })
  })

  it('falls in when the move ends on a pit', () => {
    const { game, robot, play } = createGame({ pits: [1, 2] })

    const result = play('MOVE_2')

    expect(result.reboots).toMatchObject([{ robotId: robot.id, fellAt: { x: Integer(2), y: Integer(1) } }])
    expect(game.getRobotPosition(robot.id)).toEqual(REBOOT_TILE)
  })

  it('falls in when a wall stops it above a pit', () => {
    // The wall on the east side of the pit at (1, 1) ends a Move 3 there.
    const { game, robot, play } = createGame({ pits: [1], walls: [{ x: 1, direction: Direction.EAST }] })

    const result = play('MOVE_3')

    expect(result.reboots).toMatchObject([{ robotId: robot.id, fellAt: { x: Integer(1), y: Integer(1) } }])
    expect(game.getRobotPosition(robot.id)).toEqual(REBOOT_TILE)
  })

  it('falls in when a blocked push stops it above a pit', () => {
    // The wall behind the second robot blocks the whole chain.
    const { game, robot, play } = createGame({
      pits: [1], blockers: [2, 3], walls: [{ x: 3, direction: Direction.EAST }],
    })

    const result = play('MOVE_3')

    expect(result.reboots).toMatchObject([{ robotId: robot.id, fellAt: { x: Integer(1), y: Integer(1) } }])
    expect(result.pushedRobots).toEqual([])
    expect(game.getRobotPosition(robot.id)).toEqual(REBOOT_TILE)
  })

  it('pushes a robot over a pit edge without protecting it', () => {
    // Hover Unit protects only its own robot: the robot it pushes from (2, 1) into the pit at (3, 1) falls.
    const { game, robot, play } = createGame({ pits: [1, 3], blockers: [2] })

    const result = play('MOVE_2')

    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(2), y: Integer(1) })
    expect(result.reboots).toHaveLength(1)
    expect(result.reboots[0].robotId).not.toBe(robot.id)
  })

  it('still reboots when it leaves the board', () => {
    const { game, robot, play } = createGame({ pits: [] })
    robot.turn(2)

    const result = play('MOVE_1')

    expect(result.reboots).toMatchObject([{ robotId: robot.id }])
    expect(game.getRobotPosition(robot.id)).toEqual(REBOOT_TILE)
  })

  it('does not help a robot without the upgrade', () => {
    const { game, robot, play } = createGame({ pits: [1], hover: false })

    const result = play('MOVE_2')

    expect(result.reboots).toMatchObject([{ robotId: robot.id, fellAt: { x: Integer(1), y: Integer(1) } }])
    expect(game.getRobotPosition(robot.id)).toEqual(REBOOT_TILE)
  })
})
