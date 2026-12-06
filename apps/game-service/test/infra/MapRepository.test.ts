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
    database.prepare(`
      INSERT INTO map (id, name, icon, layout, difficulty_id, game_length_id)
      VALUES (?, ?, ?, ?, 'ungraded', 'ungraded')
    `).run(id, 'Extra', 'icon', layout)
  }

  type StoredRectangle = Readonly<{ x: number, y: number, width: number, height: number }>

  function insertMapWithArea(id: string, area: readonly StoredRectangle[]): void {
    const { layout } = database.prepare('SELECT layout FROM map WHERE id = ?')
      .get(EMPTY_MAP_ID) as { layout: string }
    insertMap(id, JSON.stringify({ ...JSON.parse(layout), area }))
  }

  // The picker groups the index as it arrives, so each difficulty has to come
  // back as one contiguous run.
  it('indexes every seeded map by difficulty then name, with its grades', () => {
    const index = repository.loadIndex()

    const runs = index.map((entry) => entry.difficulty).filter((name, at, all) => name !== all[at - 1])
    expect(runs).toEqual([...new Set(runs)])
    for (const difficulty of runs) {
      const names = index.filter((entry) => entry.difficulty === difficulty).map((entry) => entry.name)
      expect(names, difficulty).toEqual(names.toSorted())
    }
    expect(index.map((entry) => entry.id)).toEqual(expect.arrayContaining([EMPTY_MAP_ID, TEST_MAP_ID]))
    for (const entry of index) {
      expect(entry.name, entry.id).not.toBe('')
      expect(entry.gameLength, entry.name).not.toBe('')
    }
  })

  // The icon and the layout are what a map costs to read, so the index carries
  // neither: a refresh that finds nothing new must not pay for them.
  it('indexes a map without its icon or layout', () => {
    for (const entry of repository.loadIndex()) {
      expect(Object.keys(entry).toSorted(), entry.id)
        .toEqual(['difficulty', 'gameLength', 'id', 'name', 'retiredAt'])
    }
  })

  it('has no content for an id that was never stored', () => {
    expect(repository.load('cf1a47f6-0000-4000-8000-000000000000')._unsafeUnwrapErr())
      .toMatch(/no longer stored/)
  })

  // Icons are generated with the board's palette and then stored, so nothing
  // stops a colour being edited without them being regenerated.
  it('draws every seeded icon in the board palette', () => {
    const css = readFileSync(new URL(PALETTE, import.meta.url), 'utf8')
    const palette = [...css.matchAll(/--map-[\w-]+:\s*([^;]+);/g)].map(([, value]) => value.trim())

    for (const { id, name } of repository.loadIndex()) {
      const { icon } = repository.load(id)._unsafeUnwrap()
      expect(icon, name).toMatch(/^data:image\/svg\+xml;base64,/)
      const svg = Buffer.from(icon.split(',')[1], 'base64').toString()
      const used = new Set([...svg.matchAll(/(?:fill|stroke)="([^"]+)"/g)]
        .map(([, value]) => value)
        .filter((value) => value !== 'none'))
      for (const colour of used) expect(palette, `${name} uses ${colour}`).toContain(colour)
      expect(used.size, name).toBeGreaterThan(1)
    }
  })

  it('retires the boards the tests are written against, and offers the rest', () => {
    const byId = Object.fromEntries(repository.loadIndex().map((entry) => [entry.id, entry]))

    expect(byId[EMPTY_MAP_ID].retiredAt).toEqual(expect.any(Number))
    expect(byId[TEST_MAP_ID].retiredAt).toEqual(expect.any(Number))
    const offered = repository.loadIndex().filter((entry) => entry.retiredAt === null)
    expect(offered.map((entry) => entry.name)).not.toContain('Test Map')
    expect(offered.length).toBeGreaterThan(0)
  })

  // The seeded layouts are hand-transcribed into SQL, so the thing worth
  // asserting is that they rebuild the very same boards as the fixtures.
  it('loads layouts that rebuild the boards the code defines', () => {
    for (const [id, { layout }] of Object.entries(BOARD_LAYOUTS)) {
      expect(createBoard(repository.load(id)._unsafeUnwrap().layout)).toEqual(createBoard(layout))
    }
  })

  it('loads a buildable layout for every seeded map', () => {
    for (const { id, name } of repository.loadIndex()) {
      expect(() => createBoard(repository.load(id)._unsafeUnwrap().layout), name).not.toThrow()
    }
  })

  it('turns every seeded energy space into an energy tile', () => {
    for (const { id, name } of repository.loadIndex()) {
      const { layout } = repository.load(id)._unsafeUnwrap()
      const board = createBoard(layout)
      const listed = (layout.energySpaces ?? []).map(([x, y]) => ({ x, y }))

      expect(board.energySpaces.toSorted((a, b) => a.y - b.y || a.x - b.x), name)
        .toEqual(listed.toSorted((a, b) => a.y - b.y || a.x - b.x))
    }
  })

  it('reads directions back as directions rather than stored names', () => {
    const { layout } = repository.load(TEST_MAP_ID)._unsafeUnwrap()

    expect(layout.walls).toEqual(TEST_MAP_LAYOUT.walls)
    expect(layout.conveyors).toEqual(TEST_MAP_LAYOUT.conveyors)
  })

  it('reports a layout whose shape is wrong rather than throwing', () => {
    insertMap('wrong-shape', '{"width":3}')

    expect(repository.load('wrong-shape')._unsafeUnwrapErr()).toMatch(/has an unreadable layout/)
  })

  it('reports a layout with an unrecognised key', () => {
    const { layout } = repository.load(EMPTY_MAP_ID)._unsafeUnwrap()
    insertMap('typo', JSON.stringify({ ...layout, pit: [[1, 1]] }))

    expect(repository.load('typo')._unsafeUnwrapErr()).toMatch(/has an unreadable layout/)
  })

  it('loads a layout whose area is restated', () => {
    insertMapWithArea('restated', [{ x: 0, y: 0, width: 21, height: 15 }])

    expect(repository.load('restated').isOk()).toBe(true)
  })

  it('reports a layout whose rectangle has no area rather than throwing', () => {
    insertMapWithArea('zero-width', [{ x: 0, y: 0, width: 0, height: 15 }])

    expect(repository.load('zero-width')._unsafeUnwrapErr()).toMatch(/has an unreadable layout/)
  })

  it('reports a layout whose rectangle starts off the grid rather than throwing', () => {
    insertMapWithArea('negative-origin', [{ x: -1, y: 0, width: 21, height: 15 }])

    expect(repository.load('negative-origin')._unsafeUnwrapErr()).toMatch(/has an unreadable layout/)
  })

  describe('the schema', () => {
    it('refuses to let a layout change', () => {
      const { id } = repository.loadIndex()[0]

      expect(() => database.prepare('UPDATE map SET layout = ? WHERE id = ?').run('{}', id))
        .toThrow(/immutable/)
    })

    it('allows the display fields to change', () => {
      const { id } = repository.loadIndex()[0]
      database.prepare('UPDATE map SET name = ? WHERE id = ?').run('Renamed', id)

      expect(repository.loadIndex().some((entry) => entry.name === 'Renamed')).toBe(true)
    })

    it('refuses anything that is not JSON', () => {
      expect(() => insertMap('not-json', 'nonsense')).toThrow(/json_valid/)
    })
  })
})
