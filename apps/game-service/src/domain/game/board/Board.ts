/*
 * Authors:
 * Nathan Dane - s244832
 * Bence Gattyan - s204773
 * Eirik Sigurstein - s242338
 * Abid - s252729
 * Malte Janssen - s254294
 */


import type { LaserStrength } from '@robo-rally/game-events'
import { type Direction, type Position, neighbour, opposite, samePosition } from '@/domain/game/spatial'
import { allowsPlacement, LaserTile, StartTile, type Tile } from '@/domain/game/board/Tile'
import { Integer } from '@/numbers'

export type Antenna = Readonly<Position & { angle: number }>

export type Laser = Readonly<{ position: Position; direction: Direction; strength: LaserStrength }>

export class Board {
  // Dense in shape, sparse in content: a cell with no tile is off the board,
  // exactly as a coordinate past the grid is.
  private readonly tiles: readonly (readonly (Tile | undefined)[])[]
  private readonly checkpointTotal: number
  readonly width: number
  readonly height: number
  readonly antenna: Antenna
  readonly rebootTiles: readonly Position[]
  readonly startTiles: readonly Position[]
  readonly hasPushPanels: boolean
  readonly lasers: readonly Laser[]
  readonly energyTiles: readonly Position[]

  constructor(
    tiles: readonly (readonly (Tile | undefined)[])[],
    antenna: Antenna,
  ) {
    const width = tiles[0]?.length ?? 0
    if (width === 0 || tiles.some((row) => row.length !== width)) {
      throw new RangeError('A board must be a non-empty rectangular tile grid')
    }

    this.checkpointTotal = tiles.flat()
      .filter((tile) => tile?.checkpointNumber !== undefined).length
    this.hasPushPanels = tiles.some((row) => row.some((tile) => tile?.kind === 'PUSH_PANEL'))
    this.width = width
    this.height = tiles.length
    for (const row of tiles) for (const tile of row) if (tile) Object.freeze(tile)
    this.tiles = Object.freeze(tiles.map((row) => Object.freeze([...row])))

    if (this.getTile(antenna) === undefined || !Number.isFinite(antenna.angle)) {
      throw new RangeError('The antenna must be on the board with a finite angle')
    }
    this.antenna = Object.freeze({ ...antenna })

    // Reboot tiles in reading order: top-to-bottom, then left-to-right.
    const rebootTiles = this.tiles.flatMap((row, y) => row.flatMap((tile, x) =>
      tile?.kind === 'REBOOT' ? [{ x: Integer(x), y: Integer(y) }] : []))
    if (rebootTiles.length === 0) {
      throw new RangeError('A board requires at least one reboot tile')
    }
    if (!rebootTiles.every((position) => this.allowsPlacement(position))) {
      throw new RangeError('Reboot tiles must be outside the priority antenna')
    }
    this.rebootTiles = Object.freeze(rebootTiles.map((position) => Object.freeze(position)))

    const numberedStarts = this.tiles.flatMap((row, y) => row.flatMap((tile, x) =>
      tile instanceof StartTile ? [{ number: tile.number, position: { x: Integer(x), y: Integer(y) } }] : []))
    if (!numberedStarts.every(({ position }) => this.allowsPlacement(position))) {
      throw new RangeError('Starting tiles must be non-pit tiles on the board outside the priority antenna')
    }
    this.startTiles = Object.freeze(numberedStarts
      .sort((first, second) => first.number - second.number)
      .map(({ position }) => Object.freeze(position)))

    // Lasers in reading order: top-to-bottom, then left-to-right.
    this.lasers = Object.freeze(this.tiles.flatMap((row, y) => row.flatMap((tile, x) =>
      tile instanceof LaserTile ? [Object.freeze({
        position: Object.freeze({ x: Integer(x), y: Integer(y) }),
        direction: tile.orientation,
        strength: tile.strength,
      })] : [])))
    // Energy tiles in reading order: top-to-bottom, then left-to-right.
    const energyTiles = this.tiles.flatMap((row, y) => row.flatMap((tile, x) =>
      tile?.kind === 'ENERGY' ? [{ x: Integer(x), y: Integer(y) }] : []))
    if (!energyTiles.every((position) => this.allowsPlacement(position))) {
      throw new RangeError('Energy tiles must be non-pit tiles on the board outside the priority antenna')
    }
    this.energyTiles = Object.freeze(energyTiles.map((position) => Object.freeze(position)))
  }

  get checkpointCount(): number {
    return this.checkpointTotal
  }

  get maxPlayers(): number {
    return this.startTiles.length
  }

  getTile(position: Position): Tile | undefined {
    return this.tiles[position.y]?.[position.x]
  }

  // Tile and obstacle suitability; robot occupancy is checked separately.
  allowsPlacement(position: Position): boolean {
    return allowsPlacement(this.getTile(position)) && !this.isAntenna(position)
  }

  isAntenna(position: Position): boolean {
    return samePosition(position, this.antenna)
  }

  // A wall on either side of the boundary blocks it.
  hasWallBetween(position: Position, direction: Direction): boolean {
    return this.getTile(position)?.hasWall(direction) === true ||
      this.getTile(neighbour(position, direction))?.hasWall(opposite(direction)) === true
  }

  blocksMovementFrom(position: Position, direction: Direction): boolean {
    return this.hasWallBetween(position, direction) || this.isAntenna(neighbour(position, direction))
  }
}
