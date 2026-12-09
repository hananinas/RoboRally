import type { RobotDefinition } from '@robo-rally/game-events'
import type { DatabaseSync } from 'node:sqlite'

export type RobotRepository = Readonly<{
  loadOffered: () => readonly RobotDefinition[]
}>

type RobotRow = Readonly<{
  id: string
  name: string
}>

export function createRobotRepository(database: DatabaseSync): RobotRepository {
  const offeredQuery = database.prepare(`
    SELECT id, name FROM robots WHERE retired_at IS NULL ORDER BY name
  `)

  return {
    loadOffered() {
      return (offeredQuery.all() as RobotRow[]).map((row) => ({ id: row.id, name: row.name }))
    },
  }
}
