import { describe, expect, it } from 'vitest'
import { Board, Direction, EmptyTile, LaserTile, PitTile, RebootTile, StartTile, type Tile } from '@/domain/game/index.ts'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, gridWithRebootTiles } from '../../fixtures.ts'

const antenna = { x: Integer(0), y: Integer(0), angle: Math.PI / 2 }
const rebootTile = { x: Integer(2), y: Integer(2) }

describe('Tile and Board layout', () => {
  it('orders its starting tiles by number and rejects one on the antenna', () => {
    const at = (x: number, y: number) => ({ x: Integer(x), y: Integer(y) })
    const grid = gridWithRebootTiles(createEmptyTileGrid(3, 3), at(0, 1))

    // Declared out of number order and scanned in reading order, so neither ordering
    // would produce this result by accident.
    grid[1][2] = new StartTile(1)
    grid[1][1] = new StartTile(2)
    expect(new Board(grid, antenna).startTiles).toEqual([at(2, 1), at(1, 1)])

    grid[antenna.y][antenna.x] = new StartTile(3)
    expect(() => new Board(grid, antenna)).toThrow(RangeError)
  })

  it('stores pits with walls without counting them as checkpoints', () => {
    const pit = new PitTile([Direction.NORTH])
    const board = createTestBoard([
      [pit, new EmptyTile([], 1), new PitTile()],
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], antenna, { x: Integer(0), y: Integer(1) })

    expect(board.getTile({ x: Integer(0), y: Integer(0) })).toBe(pit)
    expect(pit.hasWall(Direction.NORTH)).toBe(true)
    expect(pit.checkpointNumber).toBeUndefined()
    expect(board.checkpointCount).toBe(1)
  })

  it('stores checkpoint state alongside walls and derives the total from the grid', () => {
    const checkpoint = new EmptyTile([Direction.NORTH], 2)
    const first = new EmptyTile([], 1)
    const empty = new EmptyTile()
    const board = createTestBoard([[checkpoint, empty, first]], antenna, { x: Integer(1), y: Integer(0) })

    expect(checkpoint.checkpointNumber).toBe(2)
    expect(checkpoint.hasWall(Direction.NORTH)).toBe(true)
    expect(empty.checkpointNumber).toBeUndefined()
    expect(board.checkpointCount).toBe(2)
    expect(createTestBoard([[new EmptyTile(), new EmptyTile()]], antenna, { x: Integer(1), y: Integer(0) }).checkpointCount).toBe(0)
    expect(board.getTile({ x: Integer(0), y: Integer(0) })).toBe(checkpoint)
  })

  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid checkpoint number %s',
    (number) => expect(() => new EmptyTile([], number)).toThrow(RangeError),
  )

  it('keeps walls on tile edges without a separate wall tile', () => {
    const walls = new Set([Direction.NORTH])
    const tile = new EmptyTile(walls)
    walls.clear()

    expect(tile.hasWall(Direction.NORTH)).toBe(true)
    expect(tile.hasWall(Direction.EAST)).toBe(false)
    expect(new EmptyTile().walls.size).toBe(0)

    const exposedWalls = tile.walls as Set<Direction>
    exposedWalls.clear()
    expect(tile.hasWall(Direction.NORTH)).toBe(true)
  })

  it('requires a rectangular grid and copies its rows', () => {
    expect(() => new Board([], antenna)).toThrow(RangeError)
    expect(() => new Board([[]], antenna)).toThrow(RangeError)
    expect(() => new Board([[new EmptyTile()], []], antenna)).toThrow(RangeError)

    const tiles = createEmptyTileGrid(2, 2)
    const original = tiles[0][0]
    const board = createTestBoard(tiles, antenna, { x: Integer(1), y: Integer(0) })
    tiles[0][0] = new EmptyTile([Direction.EAST])
    tiles.pop()

    expect(board.width).toBe(2)
    expect(board.height).toBe(2)
    expect(board.getTile({ x: Integer(0), y: Integer(0) })).toBe(original)
    expect(board.getTile({ x: Integer(1), y: Integer(1) })).toBeInstanceOf(EmptyTile)
  })

  it('freezes its tiles so a shared board cannot gain per-game state', () => {
    const board = createTestBoard(createEmptyTileGrid(2, 2), antenna, { x: Integer(1), y: Integer(1) })
    const tile = board.getTile({ x: Integer(0), y: Integer(0) })!

    expect(() => Object.assign(tile, { collected: true })).toThrow()
  })

  it('keeps an independent, frozen copy of its antenna', () => {
    const source = { x: Integer(1), y: Integer(2), angle: Math.PI / 2 }
    const board = createTestBoard(createEmptyTileGrid(3, 3), source, { x: Integer(0), y: Integer(0) })
    source.x = Integer(0)
    source.angle = 0

    expect(board.antenna).toEqual({ x: 1, y: 2, angle: Math.PI / 2 })
    expect(() => Object.assign(board.antenna, { angle: 0 })).toThrow()
  })

  it('requires the antenna to be on the board with a finite angle', () => {
    for (const invalid of [
      { x: Integer(-1), y: Integer(0), angle: 0 },
      { x: Integer(3), y: Integer(0), angle: 0 },
      { x: Integer(0), y: Integer(3), angle: 0 },
      { x: Integer(0), y: Integer(0), angle: Infinity },
      { x: Integer(0), y: Integer(0), angle: NaN },
    ]) {
      expect(() => createTestBoard(createEmptyTileGrid(3, 3), invalid, rebootTile)).toThrow(RangeError)
    }
  })

  it('lists its reboot tiles in reading order and freezes them', () => {
    const at = (x: number, y: number) => ({ x: Integer(x), y: Integer(y) })
    const tiles = createEmptyTileGrid(3, 3)
    tiles[1][1] = new RebootTile([Direction.NORTH])
    const board = createTestBoard(tiles, antenna, [at(2, 2), at(0, 1)])

    expect(board.rebootTiles).toEqual([at(0, 1), at(1, 1), at(2, 2)])
    expect(board.getTile(at(1, 1))).toMatchObject({ kind: 'REBOOT' })
    expect(board.getTile(at(1, 1))?.hasWall(Direction.NORTH)).toBe(true)
    expect(Object.isFrozen(board.rebootTiles)).toBe(true)
    expect(() => Object.assign(board.rebootTiles[0], { x: 2 })).toThrow()
  })

  it('requires a reboot tile outside the antenna', () => {
    const boardAntenna = { x: Integer(2), y: Integer(0), angle: Math.PI / 2 }
    expect(() => new Board([[new EmptyTile(), new PitTile(), new EmptyTile()]], boardAntenna)).toThrow(RangeError)
    expect(() => new Board([[new EmptyTile(), new PitTile(), new RebootTile()]], boardAntenna)).toThrow(RangeError)
    expect(new Board([[new RebootTile(), new PitTile(), new EmptyTile()]], boardAntenna).rebootTiles)
      .toEqual([{ x: 0, y: 0 }])
  })

  it('allows placement on reboot tiles without an entry effect', () => {
    const board = new Board(
      [[new EmptyTile(), new RebootTile(), new EmptyTile()]],
      { x: Integer(2), y: Integer(0), angle: 0 },
    )

    expect(board.allowsPlacement({ x: Integer(1), y: Integer(0) })).toBe(true)
    expect(board.getTile({ x: Integer(1), y: Integer(0) })?.entryEffect).toBeUndefined()
  })

  it('rejects positions outside the grid or between tiles', () => {
    const board = createTestBoard(createEmptyTileGrid(3, 3), antenna, rebootTile)
    for (const position of [
      { x: Integer(-1), y: Integer(0) },
      { x: Integer(3), y: Integer(0) },
      { x: Integer(0), y: Integer(3) },
    ]) {
      expect(board.getTile(position)).toBeUndefined()
    }
  })
})

describe('Board lasers', () => {
  const at = (x: number, y: number) => ({ x: Integer(x), y: Integer(y) })

  it('lists its lasers in reading order and freezes them', () => {
    const tiles = createEmptyTileGrid(3, 2)
    tiles[1][0] = new LaserTile(Direction.EAST, 1)
    tiles[0][2] = new LaserTile(Direction.SOUTH, 2)
    const board = createTestBoard(tiles, antenna, at(1, 1))

    expect(board.lasers).toEqual([
      { position: at(2, 0), direction: Direction.SOUTH, strength: 2 },
      { position: at(0, 1), direction: Direction.EAST, strength: 1 },
    ])
    expect(Object.isFrozen(board.lasers)).toBe(true)
    expect(() => Object.assign(board.lasers[0].position, { x: 1 })).toThrow()
    expect(createTestBoard(createEmptyTileGrid(3, 2), antenna, at(1, 1)).lasers).toEqual([])
  })

  // Row of five cells: reboot tile at x=0, antenna at x=4.
  function row(configure: (tiles: Tile[][]) => void = () => {}): Board {
    const tiles = createEmptyTileGrid(5, 1)
    configure(tiles)
    return createTestBoard(tiles, { x: Integer(4), y: Integer(0), angle: 0 }, at(0, 0))
  }

  it('runs to the edge when nothing is in the way', () => {
    const board = createTestBoard(createEmptyTileGrid(4, 4), { x: Integer(3), y: Integer(3), angle: 0 }, at(0, 0))
    expect(board.traceBeam(at(1, 1), Direction.WEST, [])).toEqual({ cells: 1, end: 'EDGE' })
    expect(board.traceBeam(at(1, 1), Direction.NORTH, [])).toEqual({ cells: 1, end: 'EDGE' })
    expect(board.traceBeam(at(1, 1), Direction.EAST, [])).toEqual({ cells: 2, end: 'EDGE' })
    expect(board.traceBeam(at(1, 1), Direction.SOUTH, [])).toEqual({ cells: 2, end: 'EDGE' })
  })

  it('stops at a wall on the near or far side of a cell boundary', () => {
    const near = row((tiles) => { tiles[0][2] = new EmptyTile([Direction.EAST]) })
    const far = row((tiles) => { tiles[0][3] = new EmptyTile([Direction.WEST]) })
    for (const board of [near, far]) {
      expect(board.traceBeam(at(1, 0), Direction.EAST, [])).toEqual({ cells: 1, end: 'WALL' })
    }
  })

  it('is blocked by a wall in its own cell and ignores walls alongside it', () => {
    const own = row((tiles) => { tiles[0][1] = new EmptyTile([Direction.EAST]) })
    expect(own.traceBeam(at(1, 0), Direction.EAST, [])).toEqual({ cells: 0, end: 'WALL' })
    const alongside = row((tiles) => { tiles[0][2] = new EmptyTile([Direction.NORTH, Direction.SOUTH]) })
    expect(alongside.traceBeam(at(1, 0), Direction.EAST, [])).toEqual({ cells: 3, end: 'ANTENNA' })
  })

  it('hits the first robot, including one on the laser tile', () => {
    const board = row()
    const robots = [
      { robotId: 'far', position: at(3, 0) },
      { robotId: 'near', position: at(2, 0) },
    ]
    expect(board.traceBeam(at(1, 0), Direction.EAST, robots)).toEqual({ cells: 1, end: 'ROBOT', robotId: 'near' })
    expect(board.traceBeam(at(2, 0), Direction.EAST, robots)).toEqual({ cells: 0, end: 'ROBOT', robotId: 'near' })
  })

  it('prefers a robot over a wall in the same cell but not over a wall before it', () => {
    const board = row((tiles) => { tiles[0][2] = new EmptyTile([Direction.EAST]) })
    expect(board.traceBeam(at(1, 0), Direction.EAST, [{ robotId: 'robot', position: at(2, 0) }]))
      .toEqual({ cells: 1, end: 'ROBOT', robotId: 'robot' })
    expect(board.traceBeam(at(1, 0), Direction.EAST, [{ robotId: 'robot', position: at(3, 0) }]))
      .toEqual({ cells: 1, end: 'WALL' })
  })

  it('stops at the priority antenna', () => {
    expect(row().traceBeam(at(1, 0), Direction.EAST, [])).toEqual({ cells: 3, end: 'ANTENNA' })
  })
})
