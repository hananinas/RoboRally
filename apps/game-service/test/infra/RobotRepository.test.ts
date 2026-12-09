import type { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRobotRepository, type RobotRepository } from '@/infra/RobotRepository'
import { createMigratedDatabase } from '../migratedDatabaseHelper.ts'

describe('RobotRepository', () => {
  let database: DatabaseSync
  let closeDatabase: () => void
  let repository: RobotRepository

  beforeEach(() => {
    ({ database, close: closeDatabase } = createMigratedDatabase())
    repository = createRobotRepository(database)
  })

  afterEach(() => closeDatabase())

  it('offers every seeded robot in name order, with a name for each', () => {
    const offered = repository.loadOffered()

    expect(offered.map((robot) => robot.name)).toEqual(offered.map((robot) => robot.name).toSorted())
    expect(offered.map((robot) => robot.id)).toEqual(expect.arrayContaining(['tank', 'fork-clamp']))
    for (const robot of offered) expect(robot.name, robot.id).not.toBe('')
  })

  it('leaves a retired robot out', () => {
    database.prepare('UPDATE robots SET retired_at = ? WHERE id = ?').run(1_700_000_000_000, 'tank')

    expect(repository.loadOffered().map((robot) => robot.id)).not.toContain('tank')
  })
})
