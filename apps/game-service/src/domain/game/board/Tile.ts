/*
 * Authors: 
 * Nathan Dane - s244832
 * Bence Gattyan - s204773
 * Eirik Sigurstein - s242338
 * Abid - s252729
 */


import type { GearRotation, LaserStrength } from '@robo-rally/game-events'
import { Direction } from '@/domain/game/spatial'

export type TileKind = 'EMPTY' | 'PIT' | 'CONVEYOR' | 'GEAR' | 'REBOOT' | 'START' | 'LASER' | 'ENERGY' | 'PUSH_PANEL'
export type TileEntryEffect = 'reboot'

// Tile suitability only; Board checks robot occupancy separately.
export function allowsPlacement(tile: Tile | undefined): boolean {
  return tile?.canOccupy === true
}

export abstract class Tile {
  abstract readonly kind: TileKind
  readonly canOccupy: boolean = true
  readonly entryEffect: TileEntryEffect | undefined = undefined
  private readonly wallDirections: Set<Direction>

  protected constructor(walls: Iterable<Direction> = [], private readonly checkpoint?: number) {
    if (checkpoint !== undefined && (!Number.isSafeInteger(checkpoint) || checkpoint < 1)) {
      throw new RangeError('Checkpoint number must be a positive integer')
    }
    this.wallDirections = new Set(walls)
  }

  get checkpointNumber(): number | undefined {
    return this.checkpoint
  }

  get walls(): ReadonlySet<Direction> {
    return new Set(this.wallDirections)
  }

  hasWall(direction: Direction): boolean {
    return this.wallDirections.has(direction)
  }
}

export class EmptyTile extends Tile {
  readonly kind = 'EMPTY'

  constructor(walls: Iterable<Direction> = [], checkpointNumber?: number) {
    super(walls, checkpointNumber)
  }
}

export class PitTile extends Tile {
  readonly kind = 'PIT'
  override readonly canOccupy = false
  override readonly entryEffect = 'reboot'

  constructor(walls: Iterable<Direction> = []) {
    super(walls)
  }
}

export const CONVEYOR_SPEEDS = [1, 2] as const

export type ConveyorSpeed = typeof CONVEYOR_SPEEDS[number]

export const CONVEYOR_LAYOUTS = [
  'straight', 'from-left', 'from-right', 'left-right',
  'straight-left', 'straight-right', 'three-way',
] as const

export type ConveyorLayout = typeof CONVEYOR_LAYOUTS[number]

export class ConveyorTile extends Tile {
  readonly kind = 'CONVEYOR'

  constructor(
    readonly speed: ConveyorSpeed,
    readonly layout: ConveyorLayout,
    readonly direction: Direction,
    walls: Iterable<Direction> = [],
    checkpointNumber?: number
  ) {
    super(walls, checkpointNumber)
  }

  get sprite(): string {
    return `conveyor-${this.speed}-${this.layout}`
  }
}

// Where robots begin. The number identifies the start position, not who spawns on it.
export class StartTile extends Tile {
  readonly kind = 'START'

  constructor(readonly number: number, walls: Iterable<Direction> = []) {
    super(walls)
  }
}

// Where robots reappear after falling; see Game.rebootRobot.
export class RebootTile extends Tile {
  readonly kind = 'REBOOT'

  constructor(walls: Iterable<Direction> = [], readonly clearanceDirection = Direction.EAST) {
    super(walls)
  }
}

export class GearTile extends Tile {
  readonly kind = 'GEAR'

  constructor(readonly rotation: GearRotation, walls: Iterable<Direction> = []) {
    super(walls)
  }
}

export class PushPanelTile extends Tile {
  readonly kind = 'PUSH_PANEL'
  readonly activeRegisters: readonly number[]

  constructor(readonly direction: Direction, registers: readonly number[], walls: Iterable<Direction> = []) {
    super(walls)
    this.activeRegisters = Object.freeze([...new Set(registers)].sort((a, b) => a - b))
  }
}

export class LaserTile extends Tile {
  readonly kind = 'LASER'

  constructor(
    readonly orientation: Direction,
    readonly strength: LaserStrength,
    walls: Iterable<Direction> = [],
    checkpointNumber?: number,
  ) {
    super(walls, checkpointNumber)
  }
}

// Holds one energy cube at the start of a game. Whether it still does is game
// state, kept by Game, since every game on a map shares its Board.
export class EnergyTile extends Tile {
  readonly kind = 'ENERGY'

  constructor(walls: Iterable<Direction> = []) {
    super(walls)
  }
}
