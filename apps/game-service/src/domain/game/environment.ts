/*
 * Authors:
 * Eirik Sigurstein - s242338
 * Nathan Dane - s244832
 * 
 * Lasers: Bence Gattyan - s204773
 * Energy: Abid - s252729 
*/

import type { GearRotation, LaserBeam } from '@robo-rally/game-events'
import type { Board } from '@/domain/game/board/Board'
import type { PlayerId, RobotId } from '@/domain/game/ids'
import type { Player } from '@/domain/game/Player'
import { pushChain, type RobotPlacements } from '@/domain/game/RobotPlacements'
import { ConveyorTile, EnergyTile, GearTile, PushPanelTile, type ConveyorLayout, type ConveyorSpeed } from '@/domain/game/board/Tile'
import { neighbour, rotateDirection, samePosition, type Direction, type Position } from '@/domain/game/spatial'

export type EnvironmentRobotState = Readonly<{
  robotId: RobotId
  position: Position
  direction: Direction
}>

type EnvironmentSnapshot = readonly (EnvironmentRobotState & Readonly<{
  playerId: PlayerId
  lastCheckpoint: number
  checkpointNumber?: number
  gearRotation?: GearRotation
  onEnergyTile: boolean
  canFire: boolean
  laserStrength: 1 | 2
}>)[]

export function captureEnvironmentSnapshot(
  board: Board,
  robotPlacements: RobotPlacements,
  players: readonly Player[],
  cancelledRobots?: ReadonlySet<RobotId>,
): EnvironmentSnapshot {
  return players.map((player) => {
    const position = robotPlacements.positionOf(player.robot.id)
    const tile = board.getTile(position)
    return {
      robotId: player.robot.id,
      position,
      direction: player.robot.direction,
      playerId: player.id,
      laserStrength: player.hasUpgrade('DOUBLE_BARREL_LASER') ? 2 : 1,
      canFire: !cancelledRobots?.has(player.robot.id),
      lastCheckpoint: player.lastCheckpoint,
      checkpointNumber: tile?.checkpointNumber,
      gearRotation: tile instanceof GearTile ? tile.rotation : undefined,
      onEnergyTile: tile instanceof EnergyTile,
    }
  })
}

// Turns are relative to the direction of travel into the destination.
const curvedEntries: Record<ConveyorLayout, readonly number[]> = {
  straight: [],
  'from-left': [1],
  'from-right': [3],
  'left-right': [1, 3],
  'straight-left': [1],
  'straight-right': [3],
  'three-way': [1, 3],
}

function conveyorPass(speed: ConveyorSpeed) {
  return (snapshot: EnvironmentSnapshot, board: Board, rebooted?: ReadonlySet<RobotId>) => {
    const candidates = snapshot.flatMap(({ robotId, position, direction }) => {
      const tile = board.getTile(position)
      if (rebooted?.has(robotId) || !(tile instanceof ConveyorTile) || tile.speed !== speed ||
          board.blocksMovementFrom(position, tile.direction)) return []

      const destination = neighbour(position, tile.direction)
      const target = board.getTile(destination)
      const turn = tile.layout !== 'straight' && target instanceof ConveyorTile
        ? curvedEntries[target.layout].find((turn) => rotateDirection(tile.direction, turn) === target.direction)
        : undefined
      const occupant = snapshot.find((robot) => samePosition(robot.position, destination))?.robotId
      return [{ robotId, position: destination, travelDirection: tile.direction, direction: rotateDirection(direction, turn ?? 0), occupant }]
    })

    const moves = new Map(candidates
      .filter((move) => !candidates.some((other) => other.robotId !== move.robotId &&
        (samePosition(move.position, other.position) ||
          (other.robotId === move.occupant && other.occupant === move.robotId))))
      .map((move) => [move.robotId, move] as const))

    // Removing a blocked move can block the robot behind it.
    let changed: boolean
    do {
      changed = false
      for (const [robotId, { occupant }] of moves) {
        if (occupant !== undefined && !moves.has(occupant)) {
          moves.delete(robotId)
          changed = true
        }
      }
    } while (changed)

    return {
      kind: 'CONVEYORS' as const,
      robots: Array.from(moves.values(), ({ robotId, position, direction, travelDirection }) => ({
        robotId, position, direction, travelDirection,
      })),
    }
  }
}

function calculatePushPanels(
  snapshot: EnvironmentSnapshot, board: Board, rebooted: ReadonlySet<RobotId> | undefined,
  registerIndex: number,
) {
  const occupantAt = (at: Position) => snapshot.find((robot) => samePosition(robot.position, at))
  const pushes = snapshot.flatMap(({ robotId, position }) => {
    const tile = board.getTile(position)
    if (!(tile instanceof PushPanelTile) || !tile.activeRegisters.includes(registerIndex + 1) ||
        rebooted?.has(robotId)) return []
    const chain = pushChain(board, position, tile.direction, occupantAt)
    if (!chain.length) return []
    return [{ position, chain, direction: tile.direction, end: neighbour(chain[0].position, tile.direction) }]
  })

  // Only the leading robot enters an empty space. Other destinations are
  // occupied by the chain itself, so a shared robot also blocks both pushes.
  const resolved = pushes.filter((push) => !pushes.some((other) => other !== push &&
    (samePosition(push.end, other.end) || push.chain.some((robot) => other.chain.includes(robot)))))
  return {
    kind: 'PUSH_PANELS' as const, registerIndex,
    panels: resolved.map((push) => push.position),
    robots: resolved.flatMap(({ chain, direction: travelDirection }) =>
      chain.map(({ robotId, direction, position }) => ({
        robotId, direction, travelDirection, position: neighbour(position, travelDirection),
      }))),
  }
}

export function calculateGears(snapshot: EnvironmentSnapshot) {
  return {
    kind: 'GEARS' as const,
    robots: snapshot.flatMap(({ robotId, position, direction, gearRotation }) =>
      gearRotation === undefined ? [] : [{
        robotId, position,
        direction: rotateDirection(direction, gearRotation === 'COUNTERCLOCKWISE' ? 1 : 3),
      }]),
  }
}

// Where a beam ends and what it hits; same vocabulary as the LASERS event
type BeamTrace = Pick<LaserBeam, 'cells' | 'end' | 'robotId'>

// A beam leaves the cell it starts in and stops at the first robot or the
// priority antenna (in the cell it occupies), the first wall on either side of
// a cell boundary (before the wall), or the edge of the board.
export function traceBeam(
  board: Board,
  origin: Position,
  direction: Direction,
  robots: readonly Readonly<{ robotId: RobotId; position: Position }>[],
): BeamTrace {
  let position = origin
  for (let cells = 0; ; cells += 1) {
    const robot = robots.find((candidate) => samePosition(candidate.position, position))
    if (robot) return { cells, end: 'ROBOT', robotId: robot.robotId }
    if (board.isAntenna(position)) return { cells, end: 'ANTENNA' }

    if (board.hasWallBetween(position, direction)) return { cells, end: 'WALL' }
    const next = neighbour(position, direction)
    if (board.getTile(next) === undefined) return { cells, end: 'EDGE' }
    position = next
  }
}

// Every board laser fires; each beam reports where it ends and what it hits.
export function calculateLasers(snapshot: EnvironmentSnapshot, board: Board) {
  return {
    kind: 'LASERS' as const,
    beams: board.lasers.map(({ position, direction, strength }) => ({
      origin: position,
      direction,
      strength,
      ...traceBeam(board, position, direction, snapshot),
    })),
  }
}

export function calculateRobotLasers(snapshot: EnvironmentSnapshot, board: Board) {
  return {
    kind: 'ROBOT_LASERS' as const,
    beams: snapshot.flatMap(({ robotId, position, direction, canFire, laserStrength }) => {
      if (!canFire) return []
      const hit = traceBeam(board, position, direction, snapshot.filter((robot) => robot.robotId !== robotId))
      return hit.end === 'ROBOT' ? [{ origin: position, direction, strength: laserStrength, ...hit }] : []
    }),
  }
}

// Who stands on an energy tile. Whether each takes a cube depends on the cubes
// still on the board and the register, which Game knows.
export function calculateEnergy(snapshot: EnvironmentSnapshot) {
  return {
    kind: 'ENERGY' as const,
    robotsOnEnergyTiles: snapshot.flatMap(({ playerId, position, onEnergyTile }) =>
      onEnergyTile ? [{ playerId, position }] : []),
  }
}

export function calculateCheckpoints(snapshot: EnvironmentSnapshot) {
  return {
    kind: 'CHECKPOINTS' as const,
    checkpointProgress: snapshot.flatMap(({ playerId, lastCheckpoint, checkpointNumber }) =>
      checkpointNumber === lastCheckpoint + 1 ? [{ playerId, lastCheckpoint: checkpointNumber }] : []),
  }
}

// 2016 Game Guide, p. 8: blue belts, green belts, push panels, gears,
// board lasers, robot lasers, energy, checkpoints. Run only implemented steps.
const blueConveyors = conveyorPass(2)
const environmentSteps = [
  blueConveyors, blueConveyors, conveyorPass(1), calculatePushPanels, calculateGears,
  calculateLasers, calculateRobotLasers, calculateEnergy, calculateCheckpoints,
] as const

export function environmentStepsFor(board: Board): readonly (typeof environmentSteps)[number][] {
  return environmentSteps.filter((step) =>
    (step !== calculateLasers || board.lasers.length > 0) && (step !== calculatePushPanels || board.hasPushPanels))
}

export type EnvironmentChanges = ReturnType<(typeof environmentSteps)[number]>
