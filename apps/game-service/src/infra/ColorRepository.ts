/*
 * Author: Malte Janssen - s254294
 */

import type { ColorOption } from '@robo-rally/game-events'
import type { DatabaseSync } from 'node:sqlite'

export type ColorRepository = Readonly<{
  loadOffered: () => readonly ColorOption[]
}>

type ColorRow = Readonly<{
  hex: string
  name: string
}>

export function createColorRepository(database: DatabaseSync): ColorRepository {
  const offeredQuery = database.prepare(`
    SELECT hex, name FROM color WHERE retired_at IS NULL ORDER BY name
  `)

  return {
    loadOffered() {
      return (offeredQuery.all() as ColorRow[]).map((row) => ({ hex: row.hex, name: row.name }))
    },
  }
}
