/*
 * Authors:
 * Bence Gattyan - s204773
 * Malte Janssen - s254294
 * Nathan Dane - s244832
 */
import { Board } from '@/domain/game/board/Board'
import type { BoardLayout, Rectangle } from '@/domain/game/board/BoardLayout'
import type { Direction } from '@/domain/game/spatial'
import { EmptyTile, EnergyTile, PitTile, ConveyorTile, GearTile, LaserTile, PushPanelTile, RebootTile, StartTile, type Tile } from '@/domain/game/board/Tile'

type Coordinate = readonly [x: number, y: number]
type Grid = (Tile | undefined)[][]

function boundingBox(area: readonly Rectangle[]): { width: number; height: number } {
  if (area.length === 0) {
    throw new RangeError('A board layout must cover at least one rectangle')
  }
  return {
    width: Math.max(...area.map(({ x, width }) => x + width)),
    height: Math.max(...area.map(({ y, height }) => y + height)),
  }
}

function coveredCells(area: readonly Rectangle[], width: number, height: number): boolean[][] {
  const covered = Array.from({ length: height }, () => Array<boolean>(width).fill(false))
  for (const rectangle of area) {
    for (let y = rectangle.y; y < rectangle.y + rectangle.height; y++) {
      for (let x = rectangle.x; x < rectangle.x + rectangle.width; x++) covered[y][x] = true
    }
  }
  return covered
}

// Every feature replaces an empty tile. Conveyors and lasers may share a checkpoint.
function occupy(
  grid: Grid,
  what: string,
  [x, y]: Coordinate,
  build: (tile: EmptyTile) => Tile,
  allowCheckpoint = false,
): void {
  const tile = grid[y]?.[x]
  if (!(tile instanceof EmptyTile) || (!allowCheckpoint && tile.checkpointNumber !== undefined)) {
    const requirement = allowCheckpoint ? 'an empty board tile' : 'an empty non-checkpoint board tile'
    throw new RangeError(`${what} at (${x}, ${y}) must occupy ${requirement}`)
  }
  grid[y][x] = build(tile)
}

export function createBoard(layout: BoardLayout): Board {
  const {
    area, walls, checkpoints, antenna, rebootTiles, pits = [], conveyors = [], gears = [], startTiles,
    pushPanels = [], boardLasers = [], energySpaces: energyTiles = [],
  } = layout
  const { width, height } = boundingBox(area)
  const covered = coveredCells(area, width, height)
  const requireOnBoard = (what: string, [x, y]: Coordinate): void => {
    if (covered[y]?.[x] !== true) throw new RangeError(`${what} at (${x}, ${y}) is outside the board`)
  }

  const wallsAt = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => new Set<Direction>()),
  )
  for (const { at, directions } of walls) {
    requireOnBoard('Wall', at)
    for (const direction of directions) wallsAt[at[1]][at[0]].add(direction)
  }

  const checkpointNumbers = Array.from({ length: height }, () =>
    Array<number | undefined>(width).fill(undefined),
  )
  checkpoints.forEach((at, index) => {
    requireOnBoard('Checkpoint', at)
    const [x, y] = at
    if (checkpointNumbers[y][x] !== undefined) {
      throw new RangeError(`Multiple checkpoints occupy (${x}, ${y})`)
    }
    checkpointNumbers[y][x] = index + 1
  })

  const grid: Grid = wallsAt.map((row, y) => row.map(
    (tileWalls, x) => covered[y][x] ? new EmptyTile(tileWalls, checkpointNumbers[y][x]) : undefined,
  ))

  for (const at of pits) occupy(grid, 'Pit', at, (tile) => new PitTile(tile.walls))
  for (const { at, speed, layout, direction } of conveyors) {
    occupy(grid, 'Conveyor', at, (tile) => new ConveyorTile(speed, layout, direction, tile.walls, tile.checkpointNumber), true)
  }
  for (const { at, rotation } of gears) occupy(grid, 'Gear', at, (tile) => new GearTile(rotation, tile.walls))
  for (const { at, direction } of rebootTiles) {
    occupy(grid, 'Reboot tile', at, (tile) => new RebootTile(tile.walls, direction))
  }
  for (const at of energyTiles) occupy(grid, 'Energy tile', at, (tile) => new EnergyTile(tile.walls))

  if (startTiles.length === 0) {
    throw new RangeError('A board layout must declare at least one starting tile')
  }
  startTiles.forEach((at, index) => {
    occupy(grid, 'Starting tile', at, (tile) => new StartTile(index + 1, tile.walls))
  })

  for (const { at, direction, beams } of boardLasers) {
    occupy(grid, 'Board laser', at, (tile) => new LaserTile(direction, beams, tile.walls, tile.checkpointNumber), true)
  }

  for (const { at, direction, activeRegisters } of pushPanels) {
    occupy(grid, 'Push panel', at, (tile) => new PushPanelTile(direction, activeRegisters, tile.walls))
  }

  return new Board(grid, antenna)
}
