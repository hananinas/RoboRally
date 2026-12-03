import type { GearRotation } from '@robo-rally/game-events'
import type { Board } from '@/domain/game/Board'
import type { PlayerId, RobotId } from '@/domain/game/ids'
import type { Player } from '@/domain/game/Player'
import type { RobotPlacements } from '@/domain/game/RobotPlacements'
import { GearTile } from '@/domain/game/Tile'
import { rotateDirection, type Direction, type Position } from '@/domain/game/spatial'

type EnvironmentRobotState = Readonly<{
  robotId: RobotId
  position: Position
  direction: Direction
}>

type EnvironmentSnapshot = readonly (EnvironmentRobotState & Readonly<{
  playerId: PlayerId
  lastCheckpoint: number
  checkpointNumber?: number
  gearRotation?: GearRotation
}>)[]

export function captureEnvironmentSnapshot(
  board: Board,
  robotPlacements: RobotPlacements,
  players: readonly Player[],
): EnvironmentSnapshot {
  return players.map((player) => {
    const position = robotPlacements.positionOf(player.robot.id)
    const tile = board.getTile(position)
    return {
      robotId: player.robot.id,
      position,
      direction: player.robot.direction,
      playerId: player.id,
      lastCheckpoint: player.lastCheckpoint,
      checkpointNumber: tile?.checkpointNumber,
      gearRotation: tile instanceof GearTile ? tile.rotation : undefined,
    }
  })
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

// Every board laser fires; each beam reports where it ends and what it hits.
export function calculateLasers(snapshot: EnvironmentSnapshot, board: Board) {
  return {
    kind: 'LASERS' as const,
    beams: board.lasers.map(({ position, direction, strength }) => ({
      origin: position,
      direction,
      strength,
      ...board.traceBeam(position, direction, snapshot),
    })),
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
export const environmentSteps = [calculateGears, calculateLasers, calculateCheckpoints] as const

// Boards without lasers skip the laser step.
export function environmentStepsFor(board: Board): readonly (typeof environmentSteps)[number][] {
  return board.lasers.length > 0 ? environmentSteps : environmentSteps.filter((step) => step !== calculateLasers)
}

export type EnvironmentChanges = ReturnType<(typeof environmentSteps)[number]>
