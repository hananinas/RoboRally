import { readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createBoard } from '@/domain/game/index'
import { createMapRepository, type MapRepository } from '@/infra/MapRepository'
import { BOARD_LAYOUTS, EMPTY_MAP_ID, TEST_MAP_ID, TEST_MAP_LAYOUT } from '../fixtures/boardLayouts.ts'
import { createMigratedDatabase } from '../migratedDatabaseHelper.ts'

const PALETTE = '../../../../packages/theme/map-palette.css'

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

  it('loads every seeded map in name order, with its display fields', () => {
    const maps = repository.loadAll()

    expect(maps.map((map) => map.name)).toEqual(maps.map((map) => map.name).toSorted())
    expect(maps.map((map) => map.id)).toEqual(expect.arrayContaining([EMPTY_MAP_ID, TEST_MAP_ID]))
    for (const map of maps) {
      expect(map.name, map.id).not.toBe('')
      expect(map.icon, map.name).toMatch(/^data:image\/svg\+xml;base64,/)
    }
  })

  // Icons are generated with the board's palette and then stored, so nothing
  // stops a colour being edited without them being regenerated.
  it('draws every seeded icon in the board palette', () => {
    const css = readFileSync(new URL(PALETTE, import.meta.url), 'utf8')
    const palette = [...css.matchAll(/--map-[\w-]+:\s*([^;]+);/g)].map(([, value]) => value.trim())

    for (const map of repository.loadAll()) {
      const svg = Buffer.from(map.icon.split(',')[1], 'base64').toString()
      const used = new Set([...svg.matchAll(/(?:fill|stroke)="([^"]+)"/g)]
        .map(([, value]) => value)
        .filter((value) => value !== 'none'))
      for (const colour of used) expect(palette, `${map.name} uses ${colour}`).toContain(colour)
      expect(used.size, map.name).toBeGreaterThan(1)
    }
  })

  it('retires the boards the tests are written against, and offers the rest', () => {
    const byId = Object.fromEntries(repository.loadAll().map((map) => [map.id, map]))

    expect(byId[EMPTY_MAP_ID].retiredAt).toEqual(expect.any(Number))
    expect(byId[TEST_MAP_ID].retiredAt).toEqual(expect.any(Number))
    const offered = repository.loadAll().filter((map) => map.retiredAt === null)
    expect(offered.map((map) => map.name)).not.toContain('Test Map')
    expect(offered.length).toBeGreaterThan(0)
  })

  // The seeded layouts are hand-transcribed into SQL, so the thing worth
  // asserting is that they rebuild the very same boards as the fixtures.
  it('loads layouts that rebuild the boards the code defines', () => {
    const stored = Object.fromEntries(repository.loadAll().map((map) => [map.id, map.layout]))

    for (const [id, { layout }] of Object.entries(BOARD_LAYOUTS)) {
      expect(createBoard(stored[id])).toEqual(createBoard(layout))
    }
  })

  it('loads a buildable layout for every seeded map', () => {
    for (const map of repository.loadAll()) {
      expect(() => createBoard(map.layout), map.name).not.toThrow()
    }
  })

  it('turns every seeded energy space into an energy tile', () => {
    for (const map of repository.loadAll()) {
      const board = createBoard(map.layout)
      const listed = (map.layout.energySpaces ?? []).map(([x, y]) => ({ x, y }))

      expect(board.energySpaces.toSorted((a, b) => a.y - b.y || a.x - b.x), map.name)
        .toEqual(listed.toSorted((a, b) => a.y - b.y || a.x - b.x))
    }
  })

  it('reads directions back as directions rather than stored names', () => {
    const testMap = repository.loadAll().find((map) => map.id === TEST_MAP_ID)!

    expect(testMap.layout.walls).toEqual(TEST_MAP_LAYOUT.walls)
    expect(testMap.layout.conveyors).toEqual(TEST_MAP_LAYOUT.conveyors)
  })

  it('rejects a layout whose shape is wrong', () => {
    insertMap('wrong-shape', '{"width":3}')

    expect(() => repository.loadAll()).toThrow(/wrong-shape has an unreadable layout/)
  })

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
