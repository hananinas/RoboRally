import type { GearRotation } from '@robo-rally/game-events'
import type { Antenna } from '@/domain/game/board/Board'
import type { ConveyorLayout, ConveyorSpeed } from '@/domain/game/board/Tile'
import type { Direction } from '@/domain/game/spatial'
import type { PositiveInteger, UnsignedInteger } from '@/numbers'

export type Rectangle = Readonly<{
  x: UnsignedInteger
  y: UnsignedInteger
  width: PositiveInteger
  height: PositiveInteger
}>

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

export type RebootSpec = Readonly<{
  at: readonly [x: number, y: number]
  direction: Direction
}>

export type PushPanelSpec = Readonly<{
  at: readonly [x: number, y: number]
  direction: Direction
  activeRegisters: readonly (1 | 2 | 3 | 4 | 5)[]
}>

export type BoardLaserSpec = Readonly<{
  at: readonly [x: number, y: number]
  direction: Direction
  beams: 1 | 2 | 3
}>

export type BoardLayout = Readonly<{
  // The board's area, and so its size. Cells of the bounding box that no
  // rectangle covers are not board.
  area: readonly Rectangle[]
  antenna: Antenna
  walls: readonly WallSpec[]
  checkpoints: readonly (readonly [x: number, y: number])[]
  pits?: readonly (readonly [x: number, y: number])[]
  gears?: readonly GearSpec[]
  conveyors?: readonly ConveyorSpec[]
  startTiles: readonly (readonly [x: number, y: number])[]
  rebootTiles: readonly RebootSpec[]
  // Each starts the game holding one energy cube.
  energySpaces?: readonly (readonly [x: number, y: number])[]
  // Recorded so a course is transcribed once; no rule reads them yet.
  pushPanels?: readonly PushPanelSpec[]
  boardLasers?: readonly BoardLaserSpec[]
}>
