import { describe, expect, it } from 'vitest'
import laserSprites from './assets/lasers.hbls?raw'
import { BOARD_CONFIG, LASER_BEAM } from './boardConfig.ts'
import { beamReach, laserAngle } from './laserBeam.ts'

describe('laser artwork', () => {
  // Each beam leaves the middle of an emitter box drawn in the sprite.
  it.each([1, 2, 3] as const)('has an emitter box per strength %s beam', (strength) => {
    const symbol = laserSprites.match(
      new RegExp(`<symbol id="laser3-s${strength}"[^>]*>([\\s\\S]*?)</symbol>`),
    )?.[1]
    const centres = [...(symbol ?? '').matchAll(/<rect [^>]*y="([\d.]+)" [^>]*height="([\d.]+)"/g)]
      .map(([, y, height]) => Number(y) + Number(height) / 2)
    expect(centres).toHaveLength(strength)
    centres.forEach((centre, index) =>
      expect(centre).toBeCloseTo(LASER_BEAM.centres[strength][index], 3),
    )
  })
})

describe('beamReach', () => {
  const { tile, gap } = BOARD_CONFIG
  const pitch = tile + gap

  it('ends at a robot or antenna centre, or at the far edge of the last cell', () => {
    expect(beamReach({ cells: 2, end: 'ROBOT' }, BOARD_CONFIG)).toBe(2 * pitch)
    expect(beamReach({ cells: 2, end: 'ANTENNA' }, BOARD_CONFIG)).toBe(2 * pitch)
    expect(beamReach({ cells: 2, end: 'WALL' }, BOARD_CONFIG)).toBe(2 * pitch + tile / 2)
    expect(beamReach({ cells: 2, end: 'EDGE' }, BOARD_CONFIG)).toBe(2 * pitch + tile / 2)
  })
})

describe('laserAngle', () => {
  it('treats east as the artwork direction', () => {
    expect(laserAngle('EAST')).toBe(0)
    expect(laserAngle('SOUTH')).toBe(90)
    expect(laserAngle('WEST')).toBe(180)
    expect(laserAngle('NORTH')).toBe(-90)
  })
})
