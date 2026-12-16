import { describe, expect, it } from 'vitest'
import { Direction, EmptyTile, EnergyTile, LaserTile, PitTile, createBoard } from '@/domain/game/index'
import { Integer } from '@/numbers'
import { EMPTY_MAP_LAYOUT, TEST_MAP_LAYOUT } from '../../../fixtures/boardLayouts.ts'

const LAYOUTS = [
  ['empty map', EMPTY_MAP_LAYOUT],
  ['test map', TEST_MAP_LAYOUT],
] as const

describe('board factory', () => {
  it('keeps test pits within the resized map and preserves their walls', () => {
    const board = createBoard(TEST_MAP_LAYOUT)
    for (const [x, y] of TEST_MAP_LAYOUT.pits) {
      expect(board.getTile({ x: Integer(x), y: Integer(y) })).toBeInstanceOf(PitTile)
    }
    expect(board.getTile({ x: Integer(12), y: Integer(7) })?.walls).toEqual(new Set([Direction.NORTH, Direction.WEST]))
  })

  it('creates the empty map with the size specified by the map and no walls', () => {
    const board = createBoard(EMPTY_MAP_LAYOUT)

    expect(board.width).toBe(EMPTY_MAP_LAYOUT.area[0].width)
    expect(board.height).toBe(EMPTY_MAP_LAYOUT.area[0].height)
    expect(board.getTile({ x: Integer(0), y: Integer(0) })).toBeInstanceOf(EmptyTile)
    expect(board.getTile({ x: Integer(board.width - 1), y: Integer(board.height - 1) })).toBeInstanceOf(EmptyTile)
    expect(board.getTile({ x: Integer(1), y: Integer(1) })?.walls.size).toBe(0)
  })

  it('applies the walls specified by the map', () => {
    const board = createBoard(TEST_MAP_LAYOUT)

    expect(board.width).toBe(TEST_MAP_LAYOUT.area[0].width)
    expect(board.height).toBe(TEST_MAP_LAYOUT.area[0].height)
    expect(board.getTile({ x: Integer(1), y: Integer(1) })?.walls).toEqual(new Set([Direction.NORTH, Direction.EAST]))
    expect(board.getTile({ x: Integer(4), y: Integer(2) })?.walls).toEqual(
      new Set([Direction.NORTH, Direction.WEST, Direction.SOUTH]),
    )
    expect(board.getTile({ x: Integer(14), y: Integer(1) })?.walls).toEqual(
      new Set([Direction.NORTH, Direction.WEST, Direction.SOUTH, Direction.EAST]),
    )
    expect(board.getTile({ x: Integer(12), y: Integer(0) })?.walls.size).toBe(0)
    expect(board.getTile({ x: Integer(0), y: Integer(0) })?.walls.size).toBe(0)
  })

  it.each(LAYOUTS)('places the checkpoints specified by the %s', (_name, layout) => {
    const board = createBoard(layout)

    expect(board.checkpointCount).toBe(2)
    expect(board.getTile({ x: Integer(10), y: Integer(6) })?.checkpointNumber).toBe(1)
    expect(board.getTile({ x: Integer(8), y: Integer(9) })?.checkpointNumber).toBe(2)
  })

  it.each(LAYOUTS)('reads the priority antenna location from the %s', (_name, layout) => {
    expect(createBoard(layout).antenna).toEqual(layout.antenna)
  })

  it.each(LAYOUTS)('places a reboot tile on each of the four %s reboot positions', (_name, layout) => {
    const board = createBoard(layout)
    const { rebootTiles, startTiles } = layout
    const keys = rebootTiles.map(({ at: [x, y] }) => `${x},${y}`)

    expect(rebootTiles).toHaveLength(4)
    expect(board.rebootTiles.map(({ x, y }) => `${x},${y}`).toSorted()).toEqual(keys.toSorted())
    for (const { x, y } of board.rebootTiles) expect(board.getTile({ x, y })?.kind).toBe('REBOOT')
    for (const { at: [x, y], direction } of rebootTiles) {
      expect(board.getTile({ x: Integer(x), y: Integer(y) }))
        .toMatchObject({ kind: 'REBOOT', clearanceDirection: direction })
    }
    expect(startTiles.filter(([x, y]) => keys.includes(`${x},${y}`))).toEqual([])
  })

  it('gives each board its own antenna object', () => {
    expect(createBoard(TEST_MAP_LAYOUT).antenna).not.toBe(createBoard(TEST_MAP_LAYOUT).antenna)
  })

  it.each(LAYOUTS)('derives the %s starting tiles from the grid in spec order', (_name, layout) => {
    const board = createBoard(layout)

    expect(board.startTiles).toEqual(layout.startTiles.map(([x, y]) => ({ x, y })))
  })

  it('reports how many players a board seats', () => {
    expect(createBoard(TEST_MAP_LAYOUT).maxPlayers).toBe(TEST_MAP_LAYOUT.startTiles.length)
  })

  // No rule builds a tile for the first two yet, so the factory can only check
  // that a course puts them somewhere that exists.
  it.each([
    ['Push panel', { pushPanels: [{ at: [99, 0], direction: Direction.NORTH, activeRegisters: [1] }] }],
  ] as const)('rejects a %s placed off the board', (what, elements) => {
    expect(() => createBoard({ ...TEST_MAP_LAYOUT, ...elements }))
      .toThrow(new RegExp(`^${what} at .* is outside the board$`))
  })

  it('rejects a board laser placed off the board', () => {
    expect(() => createBoard({
      ...TEST_MAP_LAYOUT, boardLasers: [{ at: [0, 99], direction: Direction.NORTH, beams: 1 }],
    })).toThrow(/^Board laser at .* must occupy an empty board tile$/)
  })

  it('builds a board whose elements no rule reads yet', () => {
    const board = createBoard({
      ...TEST_MAP_LAYOUT,
      pushPanels: [{ at: [1, 1], direction: Direction.NORTH, activeRegisters: [2, 4] }],
    })

    expect(board.getTile({ x: Integer(1), y: Integer(1) })).toBeInstanceOf(EmptyTile)
  })

  it('places an energy tile on each listed position, keeping its walls', () => {
    const board = createBoard({ ...TEST_MAP_LAYOUT, energySpaces: [[1, 2], [1, 1]] })

    expect(board.getTile({ x: Integer(1), y: Integer(2) })).toBeInstanceOf(EnergyTile)
    expect(board.getTile({ x: Integer(1), y: Integer(1) })).toMatchObject({ kind: 'ENERGY' })
    expect(board.getTile({ x: Integer(1), y: Integer(1) })?.walls).toEqual(new Set([Direction.NORTH, Direction.EAST]))
    expect(board.energyTiles).toEqual([{ x: 1, y: 1 }, { x: 1, y: 2 }])
  })

  it('lists no energy tiles for a layout without any', () => {
    expect(createBoard(TEST_MAP_LAYOUT).energyTiles).toEqual([])
  })

  it.each([
    ['a pit', (layout: typeof TEST_MAP_LAYOUT) => layout.pits[0]],
    ['a checkpoint', (layout: typeof TEST_MAP_LAYOUT) => layout.checkpoints[0]],
    ['a starting tile', (layout: typeof TEST_MAP_LAYOUT) => layout.startTiles[0]],
    ['a position off the board', () => [99, 99] as const],
  ] as const)('rejects an energy tile on %s', (_what, positionIn) => {
    expect(() => createBoard({ ...TEST_MAP_LAYOUT, energySpaces: [positionIn(TEST_MAP_LAYOUT)] }))
      .toThrow(/^(Energy tile|Starting tile) at .* must occupy an empty non-checkpoint board tile$/)
  })

  it('builds a laser tile that keeps its walls and checkpoint', () => {
    const board = createBoard({
      ...TEST_MAP_LAYOUT,
      boardLasers: [{ at: [10, 6], direction: Direction.SOUTH, beams: 3 }],
    })
    const tile = board.getTile({ x: Integer(10), y: Integer(6) })

    expect(tile).toBeInstanceOf(LaserTile)
    expect(tile).toMatchObject({ orientation: Direction.SOUTH, strength: 3, checkpointNumber: 1 })
    expect(board.lasers).toEqual([{ position: { x: 10, y: 6 }, direction: Direction.SOUTH, strength: 3 }])
  })

  it('creates an independent board for each call', () => {
    expect(createBoard(TEST_MAP_LAYOUT)).not.toBe(createBoard(TEST_MAP_LAYOUT))
  })
})
