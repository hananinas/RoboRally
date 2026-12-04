import type { LaserBeam, Orientation } from '@robo-rally/game-events'
import type { BoardRenderConfig } from './boardModel.ts'

// Mount and beam artwork face east; this rotates it to face the orientation
const ANGLES: Readonly<Record<Orientation, number>> = {
  NORTH: -90,
  EAST: 0,
  SOUTH: 90,
  WEST: 180,
}

export function laserAngle(orientation: Orientation): number {
  return ANGLES[orientation]
}

// Distance in pixels from the centre of the laser's cell to the end of the beam.
// The server reports what the beam hits: a robot or the antenna is reached at
// its centre, a wall or the board edge at the edge of the last cell.
export function beamReach(
  beam: Pick<LaserBeam, 'cells' | 'end'>,
  config: Pick<BoardRenderConfig, 'gap' | 'tile'>,
): number {
  const centre = beam.cells * (config.tile + config.gap)
  return beam.end === 'ROBOT' || beam.end === 'ANTENNA' ? centre : centre + config.tile / 2
}
