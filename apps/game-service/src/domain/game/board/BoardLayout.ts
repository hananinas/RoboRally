import { GEAR_ROTATIONS, ORIENTATIONS } from '@robo-rally/game-events'
import { err, ok, type Result } from 'neverthrow'
import { z } from 'zod'
import { CONVEYOR_LAYOUTS, CONVEYOR_SPEEDS } from '@/domain/game/board/Tile'
import { directionOf } from '@/domain/game/spatial'
import { Integer, PositiveInteger, UnsignedInteger } from '@/numbers'

const coordinateSchema = z.tuple([z.number().int(), z.number().int()])

const directionSchema = z.enum(ORIENTATIONS).transform(directionOf)

const rectangleSchema = z.strictObject({
  x: z.number().int(),
  y: z.number().int(),
  width: z.number().int(),
  height: z.number().int(),
}).transform(({ x, y, width, height }) => ({
  x: UnsignedInteger(x), y: UnsignedInteger(y),
  width: PositiveInteger(width), height: PositiveInteger(height),
}))

const antennaSchema = z.strictObject({
  x: z.number().int(),
  y: z.number().int(),
  angle: z.number(),
}).transform(({ x, y, angle }) => ({ x: Integer(x), y: Integer(y), angle }))

const wallSchema = z.strictObject({
  at: coordinateSchema,
  directions: z.array(directionSchema),
})

const gearSchema = z.strictObject({
  at: coordinateSchema,
  rotation: z.enum(GEAR_ROTATIONS),
})

const conveyorSchema = z.strictObject({
  at: coordinateSchema,
  speed: z.literal(CONVEYOR_SPEEDS),
  layout: z.enum(CONVEYOR_LAYOUTS),
  direction: directionSchema,
})

const rebootSchema = z.strictObject({
  at: coordinateSchema,
  direction: directionSchema,
})

const pushPanelSchema = z.strictObject({
  at: coordinateSchema,
  direction: directionSchema,
  activeRegisters: z.array(z.literal([1, 2, 3, 4, 5])).min(1),
})

const boardLaserSchema = z.strictObject({
  at: coordinateSchema,
  direction: directionSchema,
  beams: z.literal([1, 2, 3]),
})

// Strict, because the layouts are hand-authored: a mistyped optional key such as
// "pit" would otherwise drop every pit on the board without complaint.
const layoutSchema = z.strictObject({
  // The board's area, and so its size. Cells of the bounding box that no
  // rectangle covers are not board.
  area: z.array(rectangleSchema).min(1),
  antenna: antennaSchema,
  walls: z.array(wallSchema),
  checkpoints: z.array(coordinateSchema),
  pits: z.array(coordinateSchema).optional(),
  gears: z.array(gearSchema).optional(),
  conveyors: z.array(conveyorSchema).optional(),
  startTiles: z.array(coordinateSchema),
  rebootTiles: z.array(rebootSchema),
  // Recorded so a course is transcribed once; no rule reads them yet.
  pushPanels: z.array(pushPanelSchema).optional(),
  boardLasers: z.array(boardLaserSchema).optional(),
  energySpaces: z.array(coordinateSchema).optional(),
})

type DeepReadonly<T> =
  T extends number | string | boolean | bigint | symbol | null | undefined
    ? T
    : T extends object
      ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
      : T

export type BoardLayout = DeepReadonly<z.infer<typeof layoutSchema>>
export type Rectangle = DeepReadonly<z.infer<typeof rectangleSchema>>
export type WallSpec = DeepReadonly<z.infer<typeof wallSchema>>
export type GearSpec = DeepReadonly<z.infer<typeof gearSchema>>
export type ConveyorSpec = DeepReadonly<z.infer<typeof conveyorSchema>>
export type RebootSpec = DeepReadonly<z.infer<typeof rebootSchema>>
export type PushPanelSpec = DeepReadonly<z.infer<typeof pushPanelSchema>>
export type BoardLaserSpec = DeepReadonly<z.infer<typeof boardLaserSchema>>

export function parseBoardLayout(stored: string): Result<BoardLayout, string> {
  let json: unknown
  try {
    json = JSON.parse(stored)
  } catch (error) {
    return err(error instanceof Error ? error.message : 'is not JSON')
  }
  const parsed = layoutSchema.safeParse(json)
  return parsed.success ? ok(parsed.data) : err(parsed.error.message)
}
