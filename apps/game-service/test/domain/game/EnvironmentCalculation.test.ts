import { describe, expect, it } from 'vitest'
import { Direction, EmptyTile, GearTile, RobotPlacements, type Tile } from '@/domain/game/index'
import {
  calculateCheckpoints, calculateGears, calculateRobotLasers, captureEnvironmentSnapshot,
} from '@/domain/game/environment'
import { Integer } from '@/numbers'
import { createTestBoard, createTestPlayer, createTestRobot } from '../../fixtures.ts'

function position(x: number, y = 1) {
  return { x: Integer(x), y: Integer(y) }
}

function createBoard(tiles?: readonly Tile[]) {
  return createTestBoard([
    Array.from({ length: 5 }, () => new EmptyTile()),
    tiles ?? Array.from({ length: 5 }, () => new EmptyTile()),
  ], { ...position(0, 0), angle: 0 }, position(4, 0), [position(2, 0)])
}

describe('environment calculations', () => {
  function setup() {
    const board = createBoard([
      new GearTile('CLOCKWISE', [Direction.NORTH]), new EmptyTile([], 1),
      new EmptyTile(), new EmptyTile(), new EmptyTile(),
    ])
    const robotPlacements = new RobotPlacements(board)
    const players = [0, 1].map((x) => {
      const robot = createTestRobot({ id: `robot-${x}`, direction: Direction.NORTH })
      robotPlacements.place(robot.id, position(x))
      return createTestPlayer({ id: `player-${x}`, robot })
    })
    return { board, robotPlacements, players }
  }

  it('calculates gear and checkpoint changes without applying them to the game', () => {
    const { board, robotPlacements, players } = setup()
    const snapshot = captureEnvironmentSnapshot(board, robotPlacements, players)

    expect(calculateGears(snapshot)).toEqual({
      kind: 'GEARS', robots: [{ robotId: 'robot-0', position: position(0), direction: Direction.EAST }],
    })
    expect(calculateCheckpoints(snapshot)).toEqual({
      kind: 'CHECKPOINTS', checkpointProgress: [{ playerId: 'player-1', lastCheckpoint: 1 }],
    })
    expect(players[0].robot.direction).toBe(Direction.NORTH)
    expect(robotPlacements.positionOf('robot-0')).toEqual(position(0))
    expect(players[1].lastCheckpoint).toBe(0)
  })

  it.each([undefined, Direction.WEST])('uses rebooted robots as targets and respects a wall on the target cell (%s)', (wall) => {
    const board = createBoard([
      new EmptyTile(), new EmptyTile(wall === undefined ? [] : [wall]),
      new EmptyTile(), new EmptyTile(), new EmptyTile(),
    ])
    const placements = new RobotPlacements(board)
    const players = [0, 1, 4].map((x) => {
      const robot = createTestRobot({ id: `robot-${x}`, direction: x === 0 ? Direction.EAST : Direction.WEST })
      placements.place(robot.id, position(x))
      return createTestPlayer({ id: `player-${x}`, robot })
    })
    const snapshot = captureEnvironmentSnapshot(board, placements, players, new Set(['robot-1']))
    const beams = calculateRobotLasers(snapshot, board).beams
    expect(beams.map(({ origin, robotId, cells }) => [origin.x, robotId, cells]))
      .toEqual(wall === undefined ? [[0, 'robot-1', 1], [4, 'robot-1', 3]] : [[4, 'robot-1', 3]])
  })

  it('isolates calculations from later live changes', () => {
    const { board, robotPlacements, players } = setup()
    const snapshot = captureEnvironmentSnapshot(board, robotPlacements, players)
    const gearChanges = calculateGears(snapshot)
    const checkpointChanges = calculateCheckpoints(snapshot)
    robotPlacements.relocate('robot-0', position(2))
    players[0].robot.turn(1)
    players[1].completeCheckpoint(1)

    expect(calculateGears(snapshot)).toEqual(gearChanges)
    expect(calculateCheckpoints(snapshot)).toEqual(checkpointChanges)
    const nextSnapshot = captureEnvironmentSnapshot(board, robotPlacements, players)
    expect(calculateGears(nextSnapshot)).toEqual({ kind: 'GEARS', robots: [] })
    expect(calculateCheckpoints(nextSnapshot)).toEqual({ kind: 'CHECKPOINTS', checkpointProgress: [] })
  })
})
