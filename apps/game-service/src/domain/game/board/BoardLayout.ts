import type { GearRotation } from '@robo-rally/game-events'
import type { Antenna } from '@/domain/game/board/Board'
import type { ConveyorLayout, ConveyorSpeed } from '@/domain/game/board/Tile'
import type { Direction } from '@/domain/game/spatial'

export type WallSpec = Readonly<{
  at: readonly [x: number, y: number]
  directions: readonly Direction[]
}>

export type ConveyorSpec = Readonly<{
  at: readonly [x: number, y: number]
  speed: ConveyorSpeed
  layout: ConveyorLayout
  direction: Direction
}>

export type GearSpec = Readonly<{ at: readonly [number, number]; rotation: GearRotation }>

export type BoardLayout = Readonly<{
  width: number
  height: number
  antenna: Antenna
  walls: readonly WallSpec[]
  checkpoints: readonly (readonly [x: number, y: number])[]
  pits?: readonly (readonly [x: number, y: number])[]
  gears?: readonly GearSpec[]
  conveyors?: readonly ConveyorSpec[]
  startTiles: readonly (readonly [x: number, y: number])[]
  rebootTiles: readonly (readonly [x: number, y: number])[]
}>
