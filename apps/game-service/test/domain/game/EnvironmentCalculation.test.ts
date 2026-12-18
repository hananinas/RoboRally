import { describe, expect, it } from 'vitest'
import { UpgradeCard, Direction, EmptyTile, EnergyTile, GearTile, RobotPlacements, type Board, type Tile } from '@/domain/game/index'
import {
  calculateCheckpoints, calculateEnergy, calculateGears, calculateRobotLasers, captureEnvironmentSnapshot, traceBeam,
} from '@/domain/game/environment'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, createTestPlayer, createTestRobot } from '../../fixtures.ts'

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
      new EmptyTile(), new EnergyTile(), new EmptyTile(),
    ])
    const robotPlacements = new RobotPlacements(board)
    const players = [0, 1, 3].map((x) => {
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
    expect(calculateEnergy(snapshot)).toEqual({
      kind: 'ENERGY', robotsOnEnergyTiles: [{ playerId: 'player-3', position: position(3) }],
    })
    expect(players[2].energy).toBe(5)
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
    players[0].buyUpgrade(new UpgradeCard('laser', 'DOUBLE_BARREL_LASER'))._unsafeUnwrap()
    const snapshot = captureEnvironmentSnapshot(board, placements, players, new Set(['robot-1']))
    const beams = calculateRobotLasers(snapshot, board).beams
    expect(beams.map(beam => beam.strength)).toEqual(wall === undefined ? [2, 1] : [1])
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

describe('traceBeam', () => {
  const at = (x: number, y: number) => ({ x: Integer(x), y: Integer(y) })

  // Row of five cells: reboot tile at x=0, antenna at x=4.
  function row(configure: (tiles: Tile[][]) => void = () => {}): Board {
    const tiles = createEmptyTileGrid(5, 1)
    configure(tiles)
    return createTestBoard(tiles, { x: Integer(4), y: Integer(0), angle: 0 }, at(0, 0))
  }

  it('runs to the edge when nothing is in the way', () => {
    const board = createTestBoard(createEmptyTileGrid(4, 4), { x: Integer(3), y: Integer(3), angle: 0 }, at(0, 0))
    expect(traceBeam(board, at(1, 1), Direction.WEST, [])).toEqual({ cells: 1, end: 'EDGE' })
    expect(traceBeam(board, at(1, 1), Direction.NORTH, [])).toEqual({ cells: 1, end: 'EDGE' })
    expect(traceBeam(board, at(1, 1), Direction.EAST, [])).toEqual({ cells: 2, end: 'EDGE' })
    expect(traceBeam(board, at(1, 1), Direction.SOUTH, [])).toEqual({ cells: 2, end: 'EDGE' })
  })

  it('stops at a wall on the near or far side of a cell boundary', () => {
    const near = row((tiles) => { tiles[0][2] = new EmptyTile([Direction.EAST]) })
    const far = row((tiles) => { tiles[0][3] = new EmptyTile([Direction.WEST]) })
    for (const board of [near, far]) {
      expect(traceBeam(board, at(1, 0), Direction.EAST, [])).toEqual({ cells: 1, end: 'WALL' })
    }
  })

  it('is blocked by a wall in its own cell and ignores walls alongside it', () => {
    const own = row((tiles) => { tiles[0][1] = new EmptyTile([Direction.EAST]) })
    expect(traceBeam(own, at(1, 0), Direction.EAST, [])).toEqual({ cells: 0, end: 'WALL' })
    const alongside = row((tiles) => { tiles[0][2] = new EmptyTile([Direction.NORTH, Direction.SOUTH]) })
    expect(traceBeam(alongside, at(1, 0), Direction.EAST, [])).toEqual({ cells: 3, end: 'ANTENNA' })
  })

  it('hits the first robot, including one on the laser tile', () => {
    const board = row()
    const robots = [
      { robotId: 'far', position: at(3, 0) },
      { robotId: 'near', position: at(2, 0) },
    ]
    expect(traceBeam(board, at(1, 0), Direction.EAST, robots)).toEqual({ cells: 1, end: 'ROBOT', robotId: 'near' })
    expect(traceBeam(board, at(2, 0), Direction.EAST, robots)).toEqual({ cells: 0, end: 'ROBOT', robotId: 'near' })
  })

  it('prefers a robot over a wall in the same cell but not over a wall before it', () => {
    const board = row((tiles) => { tiles[0][2] = new EmptyTile([Direction.EAST]) })
    expect(traceBeam(board, at(1, 0), Direction.EAST, [{ robotId: 'robot', position: at(2, 0) }]))
      .toEqual({ cells: 1, end: 'ROBOT', robotId: 'robot' })
    expect(traceBeam(board, at(1, 0), Direction.EAST, [{ robotId: 'robot', position: at(3, 0) }]))
      .toEqual({ cells: 1, end: 'WALL' })
  })

  it('stops at the priority antenna', () => {
    expect(traceBeam(row(), at(1, 0), Direction.EAST, [])).toEqual({ cells: 3, end: 'ANTENNA' })
  })
})
