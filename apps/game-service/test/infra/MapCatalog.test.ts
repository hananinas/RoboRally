import { err } from 'neverthrow'
import { describe, expect, it, vi } from 'vitest'
import { createBoard } from '@/domain/game/index'
import type { MapRepository } from '@/infra/MapRepository'
import { logError } from '@/logger'
import { MapCatalog } from '@/infra/MapCatalog'
import { EMPTY_MAP_LAYOUT, TEST_MAP_LAYOUT } from '../fixtures/boardLayouts.ts'
import { fakeMapRepository, type FakeMap } from '../mapCatalogTestHelper.ts'

vi.mock('@/logger', () => ({
  logError: vi.fn(),
  logWarn: vi.fn(),
  logInfo: vi.fn(),
}))

function storedMap(overrides: Partial<FakeMap> = {}): FakeMap {
  return {
    id: 'map-1',
    name: 'Test Map',
    icon: 'data:image/svg+xml;base64,aaa',
    layout: TEST_MAP_LAYOUT,
    retiredAt: null,
    difficulty: 'Ungraded',
    gameLength: 'Ungraded',
    ...overrides,
  }
}

function repositoryOf(...maps: readonly FakeMap[]): MapRepository {
  return fakeMapRepository(maps)
}

function growableRepository(...maps: readonly FakeMap[]) {
  const stored = [...maps]
  return { repository: fakeMapRepository(stored), stored }
}

describe('MapCatalog', () => {
  it('builds a board for every stored map', () => {
    const catalog = MapCatalog.load(repositoryOf(
      storedMap(),
      storedMap({ id: 'map-2', name: 'Empty Map', layout: EMPTY_MAP_LAYOUT }),
    ))

    expect(catalog.offered.map((map) => map.name)).toEqual(['Test Map', 'Empty Map'])
    expect(catalog.requireMap('map-1')._unsafeUnwrap().board).toEqual(createBoard(TEST_MAP_LAYOUT))
    expect(catalog.requireMap('map-2')._unsafeUnwrap().board).toEqual(createBoard(EMPTY_MAP_LAYOUT))
  })

  // Every game on a map plays on one shared board, so the catalog must hand out
  // the same instance rather than rebuilding per lookup.
  it('hands out one board per map', () => {
    const catalog = MapCatalog.load(repositoryOf(storedMap()))

    expect(catalog.requireMap('map-1')._unsafeUnwrap().board).toBe(catalog.requireMap('map-1')._unsafeUnwrap().board)
  })

  it('has nothing for an id it does not hold', () => {
    expect(MapCatalog.load(repositoryOf(storedMap())).requireMap('absent')._unsafeUnwrapErr()).toBe('NOT_IN_CATALOG')
  })

  // A game is rebuilt on the layout it was played on, so retiring a map has to
  // take it out of the lobby without making it unloadable.
  it('stops offering a retired map but still resolves it', () => {
    const catalog = MapCatalog.load(repositoryOf(
      storedMap(),
      storedMap({ id: 'map-2', name: 'Superseded', retiredAt: 1_700_000_000_000 }),
    ))

    expect(catalog.offered.map((map) => map.id)).toEqual(['map-1'])
    expect(catalog.requireMap('map-2')._unsafeUnwrap().name).toBe('Superseded')
  })

  it('does not offer a retired map for a new lobby, though it still resolves it', () => {
    const catalog = MapCatalog.load(repositoryOf(
      storedMap(),
      storedMap({ id: 'map-2', name: 'Superseded', retiredAt: 1_700_000_000_000 }),
    ))

    expect(catalog.requireOfferedMap('map-1')._unsafeUnwrap().id).toBe('map-1')
    expect(catalog.requireOfferedMap('map-2')._unsafeUnwrapErr()).toBe('NOT_OFFERED')
    expect(catalog.requireMap('map-2')._unsafeUnwrap().name).toBe('Superseded')
  })

  it('skips a map it cannot build and keeps the rest', () => {
    const offBoard = { ...TEST_MAP_LAYOUT, checkpoints: [[99, 99]] as const }
    const catalog = MapCatalog.load(repositoryOf(
      storedMap({ id: 'broken', layout: offBoard }),
      storedMap({ id: 'intact' }),
    ))

    expect(catalog.requireMap('broken')._unsafeUnwrapErr()).toBe('NOT_IN_CATALOG')
    expect(catalog.offered.map((map) => map.id)).toEqual(['intact'])
  })

  it('skips a map whose layout cannot be read and keeps the rest', () => {
    const working = fakeMapRepository([storedMap({ id: 'unreadable' }), storedMap({ id: 'intact' })])
    const catalog = MapCatalog.load({
      ...working,
      load: (id) => id === 'unreadable' ? err('has an unreadable layout: bad shape') : working.load(id),
    })

    expect(catalog.requireMap('unreadable')._unsafeUnwrapErr()).toBe('NOT_IN_CATALOG')
    expect(catalog.offered.map((map) => map.id)).toEqual(['intact'])
  })

  it('skips an id the index offers but the content no longer has', () => {
    const catalog = MapCatalog.load({
      loadIndex: () => [
        { id: 'vanished', name: 'Vanished', retiredAt: null, difficulty: 'Ungraded', gameLength: 'Ungraded' },
        { id: 'map-1', name: 'Test Map', retiredAt: null, difficulty: 'Ungraded', gameLength: 'Ungraded' },
      ],
      load: (id) => id === 'vanished' ? err('is no longer stored') : fakeMapRepository([storedMap()]).load(id),
    })

    expect(catalog.requireMap('vanished')._unsafeUnwrapErr()).toBe('NOT_IN_CATALOG')
    expect(catalog.offered.map((map) => map.id)).toEqual(['map-1'])
  })

  it('refuses to start when no map is usable', () => {
    const working = fakeMapRepository([storedMap()])

    expect(() => MapCatalog.load({ ...working, load: () => err('has an unreadable layout: bad shape') }))
      .toThrow(/No usable map/)
  })

  describe('refreshing', () => {
    it('picks up a map added after startup', () => {
      const { repository, stored } = growableRepository(storedMap())
      const catalog = MapCatalog.load(repository)
      stored.push(storedMap({ id: 'map-2', name: 'Added', layout: EMPTY_MAP_LAYOUT }))

      expect(catalog.requireMap('map-2')._unsafeUnwrapErr()).toBe('NOT_IN_CATALOG')
      catalog.refresh()

      expect(catalog.requireMap('map-2')._unsafeUnwrap().name).toBe('Added')
      expect(catalog.offered.map((map) => map.id)).toEqual(['map-1', 'map-2'])
    })

    // A layout cannot change, so a board already built stays valid and a
    // refresh must not pay to rebuild it.
    it('keeps the board it already built', () => {
      const { repository } = growableRepository(storedMap())
      const catalog = MapCatalog.load(repository)
      const before = catalog.requireMap('map-1')._unsafeUnwrap().board

      catalog.refresh()

      expect(catalog.requireMap('map-1')._unsafeUnwrap().board).toBe(before)
    })

    it('reads the content of a map only once, however often it refreshes', () => {
      const working = fakeMapRepository([storedMap()])
      const load = vi.fn(working.load)
      const catalog = MapCatalog.load({ ...working, load })

      catalog.refresh()
      catalog.refresh()

      expect(load).toHaveBeenCalledTimes(1)
      expect(catalog.offered.map((map) => map.id)).toEqual(['map-1'])
    })

    // A layout may never change, so a map that could not be used once never can
    // be: retrying it would only repeat the read and the log.
    it('does not retry or re-report an unusable map', () => {
      const working = fakeMapRepository([storedMap({ id: 'unreadable' }), storedMap({ id: 'intact' })])
      const load = vi.fn((id: string) =>
        id === 'unreadable' ? err('has an unreadable layout: bad shape') : working.load(id))
      const catalog = MapCatalog.load({ ...working, load })
      load.mockClear()
      vi.mocked(logError).mockClear()

      catalog.refresh()
      catalog.refresh()

      expect(load).not.toHaveBeenCalled()
      expect(logError).not.toHaveBeenCalled()
      expect(catalog.offered.map((map) => map.id)).toEqual(['intact'])
    })

    it('stops offering a map retired after startup', () => {
      const { repository, stored } = growableRepository(
        storedMap(),
        storedMap({ id: 'map-2', name: 'Other', layout: EMPTY_MAP_LAYOUT }),
      )
      const catalog = MapCatalog.load(repository)
      stored[1] = { ...stored[1], retiredAt: 1_700_000_000_000 }

      catalog.refresh()

      expect(catalog.offered.map((map) => map.id)).toEqual(['map-1'])
      expect(catalog.requireOfferedMap('map-2')._unsafeUnwrapErr()).toBe('NOT_OFFERED')
      expect(catalog.requireMap('map-2')._unsafeUnwrap().name).toBe('Other')
    })

    it('keeps serving the maps it has when the database fails', () => {
      const working = fakeMapRepository([storedMap()])
      let failing = false
      const catalog = MapCatalog.load({
        ...working,
        loadIndex: () => {
          if (failing) throw new Error('database is locked')
          return working.loadIndex()
        },
      })
      failing = true

      expect(() => catalog.refresh()).not.toThrow()
      expect(catalog.offered.map((map) => map.id)).toEqual(['map-1'])
    })

    it('does not swallow a database failure at startup', () => {
      const repository = {
        loadIndex: vi.fn(() => { throw new Error('no such table: maps') }),
        load: vi.fn(() => err('is no longer stored')),
      }

      expect(() => MapCatalog.load(repository)).toThrow('no such table: maps')
    })
  })
})
