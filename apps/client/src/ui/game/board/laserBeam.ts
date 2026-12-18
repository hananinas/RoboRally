/*
 * Authors:
 * Nathan Dane - s244832
 * Bence Gattyan - s204773
 */

import type { LaserBeam, Orientation } from '@robo-rally/game-events'
import { LASER_BEAM } from './boardConfig.ts'
import type { RippleSource } from './boardMath.ts'
import type { BoardRenderConfig } from '../../../domain/game/board/boardModel.ts'

// Mount and beam artwork face east; this rotates it to face the orientation
const DIRECTIONS: Readonly<Record<Orientation, { angle: number; dx: number; dy: number }>> = {
  NORTH: { angle: -90, dx: 0, dy: -1 },
  EAST: { angle: 0, dx: 1, dy: 0 },
  SOUTH: { angle: 90, dx: 0, dy: 1 },
  WEST: { angle: 180, dx: -1, dy: 0 },
}

export function laserAngle(orientation: Orientation): number {
  return DIRECTIONS[orientation].angle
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

export function laserRippleSources(beams: readonly LaserBeam[]): readonly RippleSource[] {
  const sources: RippleSource[] = []
  const hitTiles = new Set<string>()
  for (const { origin, orientation, cells, end } of beams) {
    sources.push({ ...origin, amplitudeScale: LASER_BEAM.ripple.fire })
    if (end !== 'ROBOT') continue
    const { dx, dy } = DIRECTIONS[orientation]
    const x = origin.x + dx * cells
    const y = origin.y + dy * cells
    const tile = `${x},${y}`
    if (hitTiles.has(tile)) continue
    hitTiles.add(tile)
    sources.push({ x, y, amplitudeScale: LASER_BEAM.ripple.hit })
  }
  return sources
}
