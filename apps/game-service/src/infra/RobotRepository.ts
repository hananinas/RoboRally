import type { RobotDefinition } from '@robo-rally/game-events'
import type { DatabaseSync } from 'node:sqlite'

export type RobotRepository = Readonly<{
  loadAll: () => readonly RobotDefinition[]
}>

type RobotRow = Readonly<{
  id: string
  name: string
  sprite: string
  preview_size: number
  retired_at: string | null
}>

export function createRobotRepository(database: DatabaseSync): RobotRepository {
  const allQuery = database.prepare(`
    SELECT id, name, sprite, preview_size, retired_at FROM robots ORDER BY name
  `)

  return {
    loadAll() {
      return (allQuery.all() as RobotRow[]).map((row) => ({
        id: row.id,
        name: row.name,
        sprite: row.sprite,
        previewSize: row.preview_size,
        retired: row.retired_at !== null,
      }))
    },
  }
}
