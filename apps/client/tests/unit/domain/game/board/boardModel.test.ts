import { describe, expect, it } from 'vitest'
import { createBoardRenderModel } from '../../../../../src/domain/game/board/boardModel.ts'
import { rectangularBoard } from '../../../../../src/domain/game/board/testBoards.ts'

describe('createBoardRenderModel', () => {
  // A course assembled from several gameboards leaves part of its bounding box
  // off the board, and those cells must not be drawn as floor.
  it('omits cells outside the board area', () => {
    const board = createBoardRenderModel(3, 2, {
      area: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 1 }],
    })

    expect(board.cells.map(({ x, y }) => `${x},${y}`)).toEqual(['0,0', '1,0', '2,0', '0,1'])
    expect(board.columns).toBe(3)
    expect(board.rows).toBe(2)
  })

  it('creates a complete row-major grid', () => {
    const board = rectangularBoard(3, 2, {
      hole: [[1, 0]],
      laser: [{ x: 2, y: 1, orientation: 'WEST', strength: 2 }],
    })

    expect(board.cells.map(({ x, y, tile }) => ({ x, y, tile }))).toEqual([
      { x: 0, y: 0, tile: 'empty' },
      { x: 1, y: 0, tile: 'hole' },
      { x: 2, y: 0, tile: 'empty' },
      { x: 0, y: 1, tile: 'empty' },
      { x: 1, y: 1, tile: 'empty' },
      { x: 2, y: 1, tile: 'laser' },
    ])
    expect(board.cells.every((cell) => Object.values(cell.walls).every((wall) => !wall))).toBe(true)
    expect(board.cells[5]).toMatchObject({ laserOrientation: 'WEST', laserStrength: 2 })
  })

  it('copies antenna configuration and rejects off-board positions or invalid facing', () => {
    const antenna = { x: 1, y: 0, angle: Math.PI / 4 }
    const board = rectangularBoard(2, 1, { antenna })
    antenna.x = 0
    expect(board.antenna).toEqual({ x: 1, y: 0, angle: Math.PI / 4 })
    expect(Object.isFrozen(board.antenna)).toBe(true)
    expect(() => rectangularBoard(1, 1, { antenna: { ...antenna, x: 1 } })).toThrow(RangeError)
    expect(() => rectangularBoard(1, 1, { antenna: { ...antenna, angle: NaN } })).toThrow(RangeError)
  })

  it('keeps both gear directions alongside their walls', () => {
    const board = rectangularBoard(3, 1, {
      gearClockwise: [[0, 0]], gearCounterclockwise: [[1, 0]],
      walls: [{ x: 0, y: 0, north: true }],
    })
    expect(board.cells.map(({ tile }) => tile)).toEqual(['gearClockwise', 'gearCounterclockwise', 'empty'])
    expect(board.cells[0].walls.north).toBe(true)
  })

  it('rejects gears outside the board and conflicting tile assignments', () => {
    expect(() => rectangularBoard(1, 1, { gearClockwise: [[1, 0]] })).toThrow(/outside the board/)
    expect(() => rectangularBoard(1, 1, {
      gearClockwise: [[0, 0]], gearCounterclockwise: [[0, 0]],
    })).toThrow(/assigned twice/)
    expect(() => rectangularBoard(1, 1, {
      hole: [[0, 0]], gearCounterclockwise: [[0, 0]],
    })).toThrow(/assigned twice/)
  })

  it('rejects invalid dimensions and assignments', () => {
    expect(() => rectangularBoard(0, 1)).toThrow(RangeError)
    expect(() => rectangularBoard(1, 1, { hole: [[1, 0]] })).toThrow(
      RangeError,
    )
    expect(() =>
      rectangularBoard(2, 1, {
        hole: [[1, 0]],
        laser: [{ x: 1, y: 0, orientation: 'EAST', strength: 1 }],
      }),
    ).toThrow(/assigned twice/)
  })

  it('normalizes directional walls on every tile', () => {
    const board = rectangularBoard(2, 1, {
      walls: [{ x: 1, y: 0, north: true, west: true }],
    })

    expect(board.cells[0].walls).toEqual({
      north: false,
      east: false,
      south: false,
      west: false,
    })
    expect(board.cells[1].walls).toEqual({
      north: true,
      east: false,
      south: false,
      west: true,
    })
    expect(Object.isFrozen(board.cells[1].walls)).toBe(true)
    expect(Object.isFrozen(board.cells[1])).toBe(true)
    expect(Object.isFrozen(board.cells)).toBe(true)
  })

  it('stores checkpoints on cells alongside walls and tile state', () => {
    const board = rectangularBoard(2, 1, {
      walls: [{ x: 1, y: 0, north: true }],
      checkpoints: [{ x: 1, y: 0, checkpointNumber: 2 }],
    })
    expect(board.cells[0].checkpointNumber).toBeUndefined()
    expect(board.cells[1]).toMatchObject({ tile: 'empty', checkpointNumber: 2, walls: { north: true } })
    expect(Object.isFrozen(board.cells[1])).toBe(true)
  })

  it('rejects invalid checkpoint assignments', () => {
    for (const checkpointNumber of [0, -1, 1.5, Infinity]) {
      expect(() => rectangularBoard(1, 1, {
        checkpoints: [{ x: 0, y: 0, checkpointNumber }],
      })).toThrow(RangeError)
    }
    expect(() => rectangularBoard(1, 1, {
      checkpoints: [{ x: 1, y: 0, checkpointNumber: 1 }],
    })).toThrow(/outside the board/)
    expect(() => rectangularBoard(1, 1, {
      checkpoints: [{ x: 0, y: 0, checkpointNumber: 1 }, { x: 0, y: 0, checkpointNumber: 2 }],
    })).toThrow(RangeError)
  })

  it('marks reboot tiles on their cells', () => {
    const board = rectangularBoard(3, 1, {
      checkpoints: [{ x: 2, y: 0, checkpointNumber: 1 }],
      rebootTiles: [{ x: 0, y: 0 }, { x: 2, y: 0 }],
    })
    expect(board.cells.map((cell) => cell.reboot)).toEqual([true, undefined, true])
    expect(board.cells[2]).toMatchObject({ tile: 'empty', checkpointNumber: 1, reboot: true })
  })

  it('rejects reboot tiles off the board, on pits or listed twice', () => {
    expect(() => rectangularBoard(1, 1, { rebootTiles: [{ x: 1, y: 0 }] })).toThrow(/outside the board/)
    expect(() => rectangularBoard(1, 1, { hole: [[0, 0]], rebootTiles: [{ x: 0, y: 0 }] })).toThrow(RangeError)
    expect(() => rectangularBoard(1, 1, { rebootTiles: [{ x: 0, y: 0 }, { x: 0, y: 0 }] })).toThrow(RangeError)
  })

  it('marks energy tiles, and their cube, on their cells', () => {
    const board = rectangularBoard(3, 1, {
      energyTiles: [{ x: 0, y: 0, energyCube: true }, { x: 2, y: 0, energyCube: false }],
    })
    expect(board.cells.map(({ energyTile, energyCube }) => [energyTile, energyCube])).toEqual([
      [true, true], [undefined, undefined], [true, undefined],
    ])
  })

  it('rejects energy tiles off the board, on other features or listed twice', () => {
    const tile = { x: 0, y: 0, energyCube: true }
    expect(() => rectangularBoard(1, 1, { energyTiles: [{ ...tile, x: 1 }] })).toThrow(/outside the board/)
    expect(() => rectangularBoard(1, 1, { hole: [[0, 0]], energyTiles: [tile] })).toThrow(RangeError)
    expect(() => rectangularBoard(1, 1, { rebootTiles: [tile], energyTiles: [tile] })).toThrow(RangeError)
    expect(() => rectangularBoard(1, 1, {
      checkpoints: [{ x: 0, y: 0, checkpointNumber: 1 }], energyTiles: [tile],
    })).toThrow(RangeError)
    expect(() => rectangularBoard(1, 1, { energyTiles: [tile, tile] })).toThrow(RangeError)
  })

  it('rejects duplicate and off-board wall assignments', () => {
    expect(() =>
      rectangularBoard(1, 1, {
        walls: [
          { x: 0, y: 0, north: true },
          { x: 0, y: 0, east: true },
        ],
      }),
    ).toThrow(/assigned twice/)
    expect(() =>
      rectangularBoard(1, 1, {
        walls: [{ x: -1, y: 0, north: true }],
      }),
    ).toThrow(/outside the board/)
  })
})
