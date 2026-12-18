/*
 * Author: Malte Janssen - s254294
 */

import type { RobotDesign } from '@robo-rally/game-events'
import type { DatabaseSync } from 'node:sqlite'

export type RobotDesignRepository = Readonly<{
  loadAll: () => readonly RobotDesign[]
}>

type RobotDesignRow = Readonly<{
  id: string
  name: string
  sprite: string
  preview_size: number
  retired_at: string | null
}>

export function createRobotDesignRepository(database: DatabaseSync): RobotDesignRepository {
  const allQuery = database.prepare(`
    SELECT id, name, sprite, preview_size, retired_at FROM robot_design ORDER BY name
  `)

  return {
    loadAll() {
      return (allQuery.all() as RobotDesignRow[]).map((row) => ({
        id: row.id,
        name: row.name,
        sprite: row.sprite,
        previewSize: row.preview_size,
        retired: row.retired_at !== null,
      }))
    },
  }
}
