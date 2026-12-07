import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { directionOf, type BoardLayout } from '@/domain/game/index'
import { Integer, PositiveInteger, UnsignedInteger } from '@/numbers'

export type StoredMap = Readonly<{
  id: string
  name: string
  icon: string
  layout: BoardLayout
  retiredAt: number | null
  difficulty: string
  gameLength: string
}>

export type MapRepository = Readonly<{
  loadAll: () => readonly StoredMap[]
}>

const coordinateSchema = z.tuple([z.number().int(), z.number().int()])

const directionSchema = z.enum(['NORTH', 'EAST', 'SOUTH', 'WEST']).transform(directionOf)

// Strict, because the layouts are hand-authored: a mistyped optional key such as
// "pit" would otherwise drop every pit on the board without complaint.
const layoutSchema = z.strictObject({
  area: z.array(z.strictObject({
    x: z.number().int(),
    y: z.number().int(),
    width: z.number().int(),
    height: z.number().int(),
  }).transform(({ x, y, width, height }) => ({
    x: UnsignedInteger(x), y: UnsignedInteger(y),
    width: PositiveInteger(width), height: PositiveInteger(height),
  }))).min(1),
  antenna: z.strictObject({
    x: z.number().int(),
    y: z.number().int(),
    angle: z.number(),
  }).transform(({ x, y, angle }) => ({ x: Integer(x), y: Integer(y), angle })),
  walls: z.array(z.strictObject({
    at: coordinateSchema,
    directions: z.array(directionSchema),
  })),
  checkpoints: z.array(coordinateSchema),
  pits: z.array(coordinateSchema).optional(),
  gears: z.array(z.strictObject({
    at: coordinateSchema,
    rotation: z.enum(['CLOCKWISE', 'COUNTERCLOCKWISE']),
  })).optional(),
  conveyors: z.array(z.strictObject({
    at: coordinateSchema,
    speed: z.union([z.literal(1), z.literal(2)]),
    layout: z.enum([
      'straight', 'from-left', 'from-right', 'left-right',
      'straight-left', 'straight-right', 'three-way',
    ]),
    direction: directionSchema,
  })).optional(),
  startTiles: z.array(coordinateSchema),
  rebootTiles: z.array(z.strictObject({
    at: coordinateSchema,
    direction: directionSchema,
  })),
  pushPanels: z.array(z.strictObject({
    at: coordinateSchema,
    direction: directionSchema,
    activeRegisters: z.array(z.union([
      z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5),
    ])).min(1),
  })).optional(),
  boardLasers: z.array(z.strictObject({
    at: coordinateSchema,
    direction: directionSchema,
    beams: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  })).optional(),
  energySpaces: z.array(coordinateSchema).optional(),
})

type MapRow = Readonly<{
  id: string
  name: string
  icon: string
  layout: string
  retired_at: number | null
  difficulty: string
  game_length: string
}>

function parseLayout(id: string, stored: string): BoardLayout {
  const parsed = layoutSchema.safeParse(JSON.parse(stored))
  if (!parsed.success) {
    throw new Error(`Map ${id} has an unreadable layout: ${parsed.error.message}`)
  }
  return parsed.data
}

export function createMapRepository(database: DatabaseSync): MapRepository {
  // Every row, retired included: a game is rebuilt from the layout it was played
  // on, which may since have been superseded.
  const loadAllQuery = database.prepare(`
    SELECT m.id, m.name, m.icon, m.layout, m.retired_at,
           d.label AS difficulty, l.label AS game_length
    FROM maps m
    JOIN difficulties d ON d.id = m.difficulty_id
    JOIN game_lengths l ON l.id = m.game_length_id
    ORDER BY d.rank, m.name
  `)

  return {
    loadAll() {
      return (loadAllQuery.all() as MapRow[]).map((row) => ({
        id: row.id,
        name: row.name,
        icon: row.icon,
        layout: parseLayout(row.id, row.layout),
        retiredAt: row.retired_at,
        difficulty: row.difficulty,
        gameLength: row.game_length,
      }))
    },
  }
}
