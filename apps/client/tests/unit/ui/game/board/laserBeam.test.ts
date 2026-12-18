import { describe, expect, it } from 'vitest'
import laserSprites from '../../../../../src/ui/game/board/assets/lasers.hbls?raw'
import { BOARD_CONFIG, LASER_BEAM } from '../../../../../src/ui/game/board/boardConfig.ts'
import { beamReach, laserAngle, laserRippleSources } from '../../../../../src/ui/game/board/laserBeam.ts'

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

describe('laserRippleSources', () => {
  it('uses the traced impact tile once when several beams hit it', () => {
    const { fire, hit } = LASER_BEAM.ripple
    expect(laserRippleSources([
      { origin: { x: 1, y: 3 }, orientation: 'EAST', cells: 2, strength: 1, end: 'ROBOT' },
      { origin: { x: 3, y: 1 }, orientation: 'SOUTH', cells: 2, strength: 1, end: 'ROBOT' },
      { origin: { x: 2, y: 5 }, orientation: 'NORTH', cells: 1, strength: 3, end: 'WALL' },
    ])).toEqual([
      { x: 1, y: 3, amplitudeScale: fire },
      { x: 3, y: 3, amplitudeScale: hit },
      { x: 3, y: 1, amplitudeScale: fire },
      { x: 2, y: 5, amplitudeScale: fire },
    ])
  })
})
