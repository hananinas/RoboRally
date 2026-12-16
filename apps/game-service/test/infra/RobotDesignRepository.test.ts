import type { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRobotDesignRepository, type RobotDesignRepository } from '@/infra/RobotDesignRepository'
import { createMigratedDatabase } from '../migratedDatabaseHelper.ts'

describe('RobotDesignRepository', () => {
  let database: DatabaseSync
  let closeDatabase: () => void
  let repository: RobotDesignRepository

  beforeEach(() => {
    ({ database, close: closeDatabase } = createMigratedDatabase())
    repository = createRobotDesignRepository(database)
  })

  afterEach(() => closeDatabase())

  it('lists every seeded design in name order, with a name for each', () => {
    const all = repository.loadAll()

    expect(all.map((design) => design.name)).toEqual(all.map((design) => design.name).toSorted())
    expect(all.map((design) => design.id)).toEqual(expect.arrayContaining(['tank', 'fork-clamp']))
    for (const design of all) expect(design.name, design.id).not.toBe('')
  })

  it('carries a sprite sheet and a preview size for every design', () => {
    for (const design of repository.loadAll()) {
      expect(design.sprite, design.id).toMatch(/^<svg\b/)
      expect((design.sprite.match(/<symbol\b/g) ?? []).length, design.id).toBe(8)
      expect(design.previewSize, design.id).toBeGreaterThan(0)
    }
  })

  it('colours every design from the --robot-colour the client sets', () => {
    for (const design of repository.loadAll()) {
      expect(design.sprite, design.id).toContain('var(--robot-colour')
      expect(design.sprite, design.id).not.toContain('--tank-colour')
    }
  })

  it('offers no seeded design as retired', () => {
    expect(repository.loadAll().filter((design) => design.retired)).toEqual([])
  })

  it('keeps a retired design listed, so a robot in play can still be drawn', () => {
    database.prepare('UPDATE robot_design SET retired_at = ? WHERE id = ?').run(1_700_000_000_000, 'tank')

    expect(repository.loadAll().find((design) => design.id === 'tank')?.retired).toBe(true)
  })
})
