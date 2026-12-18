/*
 * Author: Malte Janssen - s254294
 */

import type { DatabaseSync } from 'node:sqlite'
import { err, type Result } from 'neverthrow'
import { parseBoardLayout, type BoardLayout } from '@/domain/game/index'

export type MapIndexEntry = Readonly<{
  id: string
  name: string
  retiredAt: number | null
  difficulty: string
  gameLength: string
}>

export type MapContent = Readonly<{
  icon: string
  layout: BoardLayout
}>

export type MapRepository = Readonly<{
  loadIndex: () => readonly MapIndexEntry[]
  load: (id: string) => Result<MapContent, string>
}>

type IndexRow = Readonly<{
  id: string
  name: string
  retired_at: number | null
  difficulty: string
  game_length: string
}>

type ContentRow = Readonly<{
  icon: string
  layout: string
}>

export function createMapRepository(database: DatabaseSync): MapRepository {
  // Every row, retired included: a game is rebuilt from the layout it was played
  // on, which may since have been superseded.
  const indexQuery = database.prepare(`
    SELECT m.id, m.name, m.retired_at,
           d.label AS difficulty, l.label AS game_length
    FROM map m
    JOIN difficulty d ON d.id = m.difficulty_id
    JOIN game_length l ON l.id = m.game_length_id
    ORDER BY d.rank, m.name
  `)
  const contentQuery = database.prepare(`
    SELECT icon, layout FROM map WHERE id = ?
  `)

  return {
    loadIndex() {
      return (indexQuery.all() as IndexRow[]).map((row) => ({
        id: row.id,
        name: row.name,
        retiredAt: row.retired_at,
        difficulty: row.difficulty,
        gameLength: row.game_length,
      }))
    },

    load(id) {
      const row = contentQuery.get(id) as ContentRow | undefined
      if (row === undefined) return err('is no longer stored')
      return parseBoardLayout(row.layout)
        .map((layout) => ({ icon: row.icon, layout }))
        .mapErr((reason) => `has an unreadable layout: ${reason}`)
    },
  }
}
