import type { DatabaseSync } from 'node:sqlite'
import { parseBoardLayout, type BoardLayout } from '@/domain/game/board/BoardLayout'

export type MapIndexEntry = Readonly<{
  id: string
  name: string
  retiredAt: number | null
}>

export type MapContent = Readonly<{
  icon: string
  layout: BoardLayout
}>

export type MapRepository = Readonly<{
  loadIndex: () => readonly MapIndexEntry[]
  load: (id: string) => MapContent | undefined
}>

type IndexRow = Readonly<{
  id: string
  name: string
  retired_at: number | null
}>

type ContentRow = Readonly<{
  icon: string
  layout: string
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
  const indexQuery = database.prepare(`
    SELECT id, name, retired_at FROM maps ORDER BY name
  `)
  const contentQuery = database.prepare(`
    SELECT icon, layout FROM maps WHERE id = ?
  `)

  return {
    loadIndex() {
      return (indexQuery.all() as IndexRow[]).map((row) => ({
        id: row.id,
        name: row.name,
        retiredAt: row.retired_at,
      }))
    },

    load(id) {
      const row = contentQuery.get(id) as ContentRow | undefined
      if (row === undefined) return undefined
      return { icon: row.icon, layout: parseLayout(id, row.layout) }
    },
  }
}
