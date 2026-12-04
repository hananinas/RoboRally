import type { DatabaseSync } from 'node:sqlite'
import { parseBoardLayout, type BoardLayout } from '@/domain/game/board/BoardLayout'

export type StoredMap = Readonly<{
  id: string
  name: string
  icon: string
  layout: BoardLayout
  retiredAt: number | null
}>

export type MapRepository = Readonly<{
  loadAll: () => readonly StoredMap[]
}>

type MapRow = Readonly<{
  id: string
  name: string
  icon: string
  layout: string
  retired_at: number | null
}>

function parseLayout(id: string, stored: string): BoardLayout {
  const parsed = parseBoardLayout(stored)
  if (parsed.isErr()) {
    throw new Error(`Map ${id} has an unreadable layout: ${parsed.error}`)
  }
  return parsed.value
}

export function createMapRepository(database: DatabaseSync): MapRepository {
  // Every row, retired included: a game is rebuilt from the layout it was played
  // on, which may since have been superseded.
  const loadAllQuery = database.prepare(`
    SELECT id, name, icon, layout, retired_at FROM maps ORDER BY name
  `)

  return {
    loadAll() {
      return (loadAllQuery.all() as MapRow[]).map((row) => ({
        id: row.id,
        name: row.name,
        icon: row.icon,
        layout: parseLayout(row.id, row.layout),
        retiredAt: row.retired_at,
      }))
    },
  }
}
