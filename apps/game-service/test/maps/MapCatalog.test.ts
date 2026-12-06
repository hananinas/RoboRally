import { describe, expect, it, vi } from 'vitest'
import { createBoard } from '@/domain/game/index'
import type { MapRepository } from '@/infra/MapRepository'
import { MapCatalog } from '@/maps/MapCatalog'
import { EMPTY_MAP_LAYOUT, TEST_MAP_LAYOUT } from '../fixtures/boardLayouts.ts'
import { fakeMapRepository, type FakeMap } from '../mapCatalogTestHelper.ts'

function storedMap(overrides: Partial<FakeMap> = {}): FakeMap {
  return {
    id: 'map-1',
    name: 'Test Map',
    icon: 'data:image/svg+xml;base64,aaa',
    layout: TEST_MAP_LAYOUT,
    retiredAt: null,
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
    const catalog = new MapCatalog(repositoryOf(
      storedMap(),
      storedMap({ id: 'map-2', name: 'Empty Map', layout: EMPTY_MAP_LAYOUT }),
    ))

    expect(catalog.offered.map((map) => map.name)).toEqual(['Test Map', 'Empty Map'])
    expect(catalog.get('map-1')!.board).toEqual(createBoard(TEST_MAP_LAYOUT))
    expect(catalog.get('map-2')!.board).toEqual(createBoard(EMPTY_MAP_LAYOUT))
  })

  // Every game on a map plays on one shared board, so the catalog must hand out
  // the same instance rather than rebuilding per lookup.
  it('hands out one board per map', () => {
    const catalog = new MapCatalog(repositoryOf(storedMap()))

    expect(catalog.get('map-1')!.board).toBe(catalog.get('map-1')!.board)
  })

  it('has nothing for an id it does not hold', () => {
    expect(new MapCatalog(repositoryOf(storedMap())).get('absent')).toBeUndefined()
  })

  // A game is rebuilt on the layout it was played on, so retiring a map has to
  // take it out of the lobby without making it unloadable.
  it('stops offering a retired map but still resolves it', () => {
    const catalog = new MapCatalog(repositoryOf(
      storedMap(),
      storedMap({ id: 'map-2', name: 'Superseded', retiredAt: 1_700_000_000_000 }),
    ))

    expect(catalog.offered.map((map) => map.id)).toEqual(['map-1'])
    expect(catalog.get('map-2')!.name).toBe('Superseded')
  })

  it('skips a map it cannot build and keeps the rest', () => {
    const offBoard = { ...TEST_MAP_LAYOUT, checkpoints: [[99, 99]] as const }
    const catalog = new MapCatalog(repositoryOf(
      storedMap({ id: 'broken', layout: offBoard }),
      storedMap({ id: 'intact' }),
    ))

    expect(catalog.get('broken')).toBeUndefined()
    expect(catalog.offered.map((map) => map.id)).toEqual(['intact'])
  })

  it('skips an id the index offers but the content no longer has', () => {
    const catalog = new MapCatalog({
      loadIndex: () => [{ id: 'vanished', name: 'Vanished', retiredAt: null }],
      load: () => undefined,
    })

    expect(catalog.get('vanished')).toBeUndefined()
    expect(catalog.offered).toEqual([])
  })

  describe('refreshing', () => {
    it('picks up a map added after startup', () => {
      const { repository, stored } = growableRepository(storedMap())
      const catalog = new MapCatalog(repository)
      stored.push(storedMap({ id: 'map-2', name: 'Added', layout: EMPTY_MAP_LAYOUT }))

      expect(catalog.get('map-2')).toBeUndefined()
      catalog.refresh()

      expect(catalog.get('map-2')!.name).toBe('Added')
      expect(catalog.offered.map((map) => map.id)).toEqual(['map-1', 'map-2'])
    })

    // A layout cannot change, so a board already built stays valid and a
    // refresh must not pay to rebuild it.
    it('keeps the board it already built', () => {
      const { repository } = growableRepository(storedMap())
      const catalog = new MapCatalog(repository)
      const before = catalog.get('map-1')!.board

      catalog.refresh()

      expect(catalog.get('map-1')!.board).toBe(before)
    })

    // The icon and the layout are the expensive columns, and only a build reads
    // them: discovering that nothing changed must not touch them at all.
    it('reads the content of a map only once, however often it refreshes', () => {
      const working = fakeMapRepository([storedMap()])
      const load = vi.fn(working.load)
      const catalog = new MapCatalog({ ...working, load })

      catalog.refresh()
      catalog.refresh()

      expect(load).toHaveBeenCalledTimes(1)
      expect(catalog.offered.map((map) => map.id)).toEqual(['map-1'])
    })

    it('stops offering a map retired after startup', () => {
      const { repository, stored } = growableRepository(
        storedMap(),
        storedMap({ id: 'map-2', name: 'Other', layout: EMPTY_MAP_LAYOUT }),
      )
      const catalog = new MapCatalog(repository)
      stored[1] = { ...stored[1], retiredAt: 1_700_000_000_000 }

      catalog.refresh()

      expect(catalog.offered.map((map) => map.id)).toEqual(['map-1'])
      expect(catalog.get('map-2')!.name).toBe('Other')
    })

    it('keeps serving the maps it has when the database fails', () => {
      const working = fakeMapRepository([storedMap()])
      let failing = false
      const catalog = new MapCatalog({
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
        load: vi.fn(() => undefined),
      }

      expect(() => new MapCatalog(repository)).toThrow('no such table: maps')
    })
  })
})
