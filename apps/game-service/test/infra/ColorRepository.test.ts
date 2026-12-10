import type { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createColorRepository, type ColorRepository } from '@/infra/ColorRepository'
import { createMigratedDatabase } from '../migratedDatabaseHelper.ts'

describe('ColorRepository', () => {
  let database: DatabaseSync
  let closeDatabase: () => void
  let repository: ColorRepository

  beforeEach(() => {
    ({ database, close: closeDatabase } = createMigratedDatabase())
    repository = createColorRepository(database)
  })

  afterEach(() => closeDatabase())

  it('offers every seeded colour in name order, with a name for each', () => {
    const offered = repository.loadOffered()

    expect(offered.map((color) => color.name)).toEqual(offered.map((color) => color.name).toSorted())
    expect(offered.length).toBeGreaterThan(1)
    for (const color of offered) {
      expect(color.name, color.hex).not.toBe('')
      expect(color.hex, color.name).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('leaves a retired colour out', () => {
    const { hex } = repository.loadOffered()[0]
    database.prepare('UPDATE colors SET retired_at = ? WHERE hex = ?').run(1_700_000_000_000, hex)

    expect(repository.loadOffered().map((color) => color.hex)).not.toContain(hex)
  })

  it('refuses a hex that is not a six-digit lowercase colour', () => {
    const insert = database.prepare('INSERT INTO colors (hex, name) VALUES (?, ?)')

    expect(() => insert.run('blue', 'Blue')).toThrow()
    expect(() => insert.run('#ABCDEF', 'Shouty')).toThrow()
    expect(() => insert.run('#abc', 'Short')).toThrow()
  })
})
