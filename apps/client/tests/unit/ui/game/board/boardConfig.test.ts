import { describe, expect, it } from 'vitest'
import {
  BOARD_COMPONENTS,
  BOARD_CONFIG,
  BOARD_RECIPES,
} from '../../../../../src/ui/game/board/boardConfig.ts'
import { DEMO_BOARD, DEMO_ROBOTS } from '../../../../../src/domain/game/board/demoBoard.ts'
import { validateBoardRendering } from '../../../../../src/domain/game/board/boardModel.ts'

describe('board rendering definition', () => {
  it('retains the current demo board and visual tuning', () => {
    expect(DEMO_BOARD.cells).toHaveLength(315)
    expect(DEMO_BOARD.cells.filter((cell) => cell.tile === 'hole')).toHaveLength(
      6,
    )
    expect(
      DEMO_BOARD.cells.filter((cell) => Object.values(cell.walls).some(Boolean)),
    ).toHaveLength(6)
    expect(DEMO_BOARD.cells.filter((cell) => cell.tile === 'laser')).toHaveLength(
      4,
    )
    expect(DEMO_ROBOTS.map((robot) => robot.position)).toEqual([
      { coordinate: { x: 9, y: 7 }, orientation: 'WEST' },
      { coordinate: { x: 10, y: 7 }, orientation: 'NORTH' },
      { coordinate: { x: 11, y: 7 }, orientation: 'SOUTH' },
    ])
    expect(BOARD_CONFIG.parallax).toBe(0.07)
    expect(BOARD_CONFIG.edgeWall).toEqual({ width: 12, cornerRadius: 5 })
    expect(BOARD_COMPONENTS.wallBlack.width).toBe(0.6)
    expect(BOARD_COMPONENTS.laser1.width).toBe(0.82)
    expect(BOARD_COMPONENTS.laser1.asset).toEqual({
      symbol: 'laser1',
      viewBox: '0 0 72 72',
    })
  })

  it('keeps pillars and laser slices on their requested planes', () => {
    expect(BOARD_RECIPES.pillar.slices.map((slice) => slice.layer)).toEqual(
      Array.from({ length: 14 }, (_, layer) => layer),
    )
    expect(BOARD_RECIPES.laser.stackBaseLayer).toBe(3)
    expect(BOARD_RECIPES.laser.slices.slice(4)).toEqual([
      { layer: 3, component: 'laser1', order: 1 },
      { layer: 4, component: 'laser1' },
      { layer: 5, component: 'laser1' },
      { layer: 6, component: 'laser3' },
    ])
  })

  it('rejects unavailable planes and shadows above ground', () => {
    expect(() =>
      validateBoardRendering(BOARD_CONFIG, BOARD_COMPONENTS, {
        ...BOARD_RECIPES,
        empty: {
          slices: [{ layer: 14, component: 'ground' }],
        },
      }),
    ).toThrow(/unavailable layer/)
    expect(() =>
      validateBoardRendering(BOARD_CONFIG, BOARD_COMPONENTS, {
        ...BOARD_RECIPES,
        empty: {
          slices: [{ layer: 1, component: 'ground', shadow: true }],
        },
      }),
    ).toThrow(/shadow above ground/)
  })
})
