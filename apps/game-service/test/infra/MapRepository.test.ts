import type { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createBoard } from '@/domain/game/index'
import { boardMaps } from '@/domain/game/board/boardMaps'
import { createMapRepository, type MapRepository } from '@/infra/MapRepository'
import { createMigratedDatabase } from '../migratedDatabaseHelper.ts'

describe('MapRepository', () => {
  let database: DatabaseSync
  let closeDatabase: () => void
  let repository: MapRepository

  beforeEach(() => {
    ({ database, close: closeDatabase } = createMigratedDatabase())
    repository = createMapRepository(database)
  })

  afterEach(() => closeDatabase())

  function insertMap(id: string, layout: string): void {
    database.prepare('INSERT INTO maps (id, name, icon, layout) VALUES (?, ?, ?, ?)')
      .run(id, 'Extra', 'icon', layout)
  }

  it('loads the seeded maps with their display fields', () => {
    const byName = Object.fromEntries(repository.loadAll().map((map) => [map.name, map]))

    expect(Object.keys(byName).sort()).toEqual(['Empty Map', 'Test Map'])
    for (const map of Object.values(byName)) {
      expect(map.id).toMatch(/^[0-9a-f-]{36}$/)
      expect(map.icon).toMatch(/^data:image\/svg\+xml;base64,/)
      expect(map.retiredAt).toBeNull()
    }
  })

  // The seeded layouts are transcribed from boardMaps by hand into SQL, so the
  // thing worth asserting is that they rebuild the very same boards.
  it('stores layouts that rebuild the boards the code defines', () => {
    const stored = Object.fromEntries(repository.loadAll().map((map) => [map.name, map.layout]))

    for (const spec of Object.values(boardMaps)) {
      expect(createBoard(stored[spec.name])).toEqual(createBoard(spec))
    }
  })

  it('reads directions back as directions rather than stored names', () => {
    const testMap = repository.loadAll().find((map) => map.name === 'Test Map')!

    expect(testMap.layout.walls).toEqual(boardMaps['test-map'].walls)
    expect(testMap.layout.conveyors).toEqual(boardMaps['test-map'].conveyors)
  })

  it('rejects a layout whose shape is wrong', () => {
    insertMap('wrong-shape', '{"width":3}')

    expect(() => repository.loadAll()).toThrow(/wrong-shape has an unreadable layout/)
  })

  // A mistyped optional key would otherwise drop every pit on the board in
  // silence, so the schema refuses anything it does not recognise.
  it('rejects a layout with an unrecognised key', () => {
    const { layout } = repository.loadAll()[0]
    insertMap('typo', JSON.stringify({ ...layout, pit: [[1, 1]] }))

    expect(() => repository.loadAll()).toThrow(/typo has an unreadable layout/)
  })

  describe('the schema', () => {
    it('refuses to let a layout change', () => {
      const { id } = repository.loadAll()[0]

      expect(() => database.prepare('UPDATE maps SET layout = ? WHERE id = ?').run('{}', id))
        .toThrow(/immutable/)
    })

    it('allows the display fields to change', () => {
      const { id } = repository.loadAll()[0]
      database.prepare('UPDATE maps SET name = ? WHERE id = ?').run('Renamed', id)

      expect(repository.loadAll().some((map) => map.name === 'Renamed')).toBe(true)
    })

    it('refuses anything that is not JSON', () => {
      expect(() => insertMap('not-json', 'nonsense')).toThrow(/json_valid/)
    })
  })
})
