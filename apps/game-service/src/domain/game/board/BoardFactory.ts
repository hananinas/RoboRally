import { Board } from '@/domain/game/board/Board'
import { boardMaps, type BoardMapName } from '@/domain/game/board/boardMaps'
import type { BoardLayout } from '@/domain/game/board/BoardLayout'
import type { Direction } from '@/domain/game/spatial'
import { EmptyTile, PitTile, ConveyorTile, GearTile, RebootTile, StartTile, type Tile } from '@/domain/game/board/Tile'
export type { BoardMapName } from '@/domain/game/board/boardMaps'

export function createBoard(layout: BoardLayout): Board {
  const { width, height, walls, checkpoints, antenna, rebootTiles, pits = [], conveyors = [], gears = [], startTiles } = layout
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('A board layout must have a positive integer width and height')
  }

  const tiles = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => new Set<Direction>()),
  )
  for (const { at, directions } of walls) {
    const [x, y] = at
    const tile = tiles[y]?.[x]

    if (!tile) throw new RangeError(`Wall at (${x}, ${y}) is outside the board`)
    for (const direction of directions) tile.add(direction)
  }

  const checkpointNumbers = Array.from({ length: height }, () =>
    Array<number | undefined>(width).fill(undefined),
  )
  checkpoints.forEach(([x, y], index) => {
    if (!tiles[y]?.[x]) {
      throw new RangeError(`Checkpoint at (${x}, ${y}) is outside the board`)
    }
    if (checkpointNumbers[y][x] !== undefined) {
      throw new RangeError(`Multiple checkpoints occupy (${x}, ${y})`)
    }
    checkpointNumbers[y][x] = index + 1
  })

  const boardTiles: Tile[][] = tiles.map((row, y) => row.map(
    (tileWalls, x) => new EmptyTile(tileWalls, checkpointNumbers[y][x]),
  ))
  for (const [x, y] of pits) {
    if (!tiles[y]?.[x] || checkpointNumbers[y][x] !== undefined) {
      throw new RangeError(`Pit at (${x}, ${y}) must occupy a non-checkpoint board tile`)
    }
    boardTiles[y][x] = new PitTile(tiles[y][x])
  }

  for (const { at: [x, y], speed, layout, direction } of conveyors) {
    const tile = boardTiles[y]?.[x]

    if (!(tile instanceof EmptyTile)) {
      throw new RangeError(
        `Conveyor at (${x}, ${y}) must occupy an unused board tile`,
      )
    }

    boardTiles[y][x] = new ConveyorTile(
      speed,
      layout,
      direction,
      tile.walls,
      tile.checkpointNumber,
    )
  }

  for (const { at: [x, y], rotation } of gears) {
    const tile = boardTiles[y]?.[x]
    if (!(tile instanceof EmptyTile) || tile.checkpointNumber !== undefined) {
      throw new RangeError(`Gear at (${x}, ${y}) must occupy an empty non-checkpoint board tile`)
    }
    boardTiles[y][x] = new GearTile(rotation, tile.walls)
  }

  for (const [x, y] of rebootTiles) {
    const tile = boardTiles[y]?.[x]
    if (!(tile instanceof EmptyTile) || tile.checkpointNumber !== undefined) {
      throw new RangeError(`Reboot tile at (${x}, ${y}) must occupy an empty non-checkpoint board tile`)
    }
    boardTiles[y][x] = new RebootTile(tile.walls)
  }

  if (startTiles.length === 0) {
    throw new RangeError('A board layout must declare at least one starting tile')
  }
  startTiles.forEach(([x, y], index) => {
    const tile = boardTiles[y]?.[x]
    if (!(tile instanceof EmptyTile) || tile.checkpointNumber !== undefined) {
      throw new RangeError(`Starting tile at (${x}, ${y}) must occupy an empty non-checkpoint board tile`)
    }
    boardTiles[y][x] = new StartTile(index + 1, tile.walls)
  })

  return new Board(boardTiles, antenna)
}

// One board per map, shared by every game on it: anything a game changes about a
// space belongs to the game, not here. Building at import also fails a malformed
// map at startup rather than on lobby.start.
export const boards: Readonly<Record<BoardMapName, Board>> = Object.freeze(
  Object.fromEntries(Object.entries(boardMaps).map(([name, spec]) => [name, createBoard(spec)])),
) as Readonly<Record<BoardMapName, Board>>
