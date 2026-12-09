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

  it('lists every seeded robot in name order, with a name for each', () => {
    const all = repository.loadAll()

    expect(all.map((robot) => robot.name)).toEqual(all.map((robot) => robot.name).toSorted())
    expect(all.map((robot) => robot.id)).toEqual(expect.arrayContaining(['tank', 'fork-clamp']))
    for (const robot of all) expect(robot.name, robot.id).not.toBe('')
  })

  it('carries a sprite sheet and a preview size for every robot', () => {
    for (const robot of repository.loadAll()) {
      expect(robot.sprite, robot.id).toMatch(/^<svg\b/)
      expect((robot.sprite.match(/<symbol\b/g) ?? []).length, robot.id).toBe(8)
      expect(robot.previewSize, robot.id).toBeGreaterThan(0)
    }
  })

  it('offers no seeded robot as retired', () => {
    expect(repository.loadAll().filter((robot) => robot.retired)).toEqual([])
  })

  it('keeps a retired robot listed, so one in play can still be drawn', () => {
    database.prepare('UPDATE robots SET retired_at = ? WHERE id = ?').run(1_700_000_000_000, 'tank')

    expect(repository.loadAll().find((robot) => robot.id === 'tank')?.retired).toBe(true)
  })
})
