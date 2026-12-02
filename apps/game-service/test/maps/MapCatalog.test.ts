import { describe, expect, it } from 'vitest'
import { createBoard } from '@/domain/game/index'
import type { MapRepository, StoredMap } from '@/infra/MapRepository'
import { createMapCatalog } from '@/maps/MapCatalog'
import { EMPTY_MAP_LAYOUT, TEST_MAP_LAYOUT } from '../fixtures/boardLayouts.ts'

function storedMap(overrides: Partial<StoredMap> = {}): StoredMap {
  return {
    id: 'map-1',
    name: 'Test Map',
    icon: 'data:image/svg+xml;base64,aaa',
    layout: TEST_MAP_LAYOUT,
    retiredAt: null,
    ...overrides,
  }
}

function repositoryOf(...maps: readonly StoredMap[]): MapRepository {
  return { loadAll: () => maps }
}

describe('MapCatalog', () => {
  it('builds a board for every stored map', () => {
    const catalog = createMapCatalog(repositoryOf(
      storedMap(),
      storedMap({ id: 'map-2', name: 'Empty Map', layout: EMPTY_MAP_LAYOUT }),
    ))

    expect(catalog.all().map((map) => map.name)).toEqual(['Test Map', 'Empty Map'])
    expect(catalog.get('map-1')!.board).toEqual(createBoard(TEST_MAP_LAYOUT))
    expect(catalog.get('map-2')!.board).toEqual(createBoard(EMPTY_MAP_LAYOUT))
  })

  // Every game on a map plays on one shared board, so the catalog must hand out
  // the same instance rather than rebuilding per lookup.
  it('hands out one board per map', () => {
    const catalog = createMapCatalog(repositoryOf(storedMap()))

    expect(catalog.get('map-1')!.board).toBe(catalog.get('map-1')!.board)
  })

  it('has nothing for an id it does not hold', () => {
    const catalog = createMapCatalog(repositoryOf(storedMap()))

    expect(catalog.get('absent')).toBeUndefined()
  })

  // A game is rebuilt on the layout it was played on, so retiring a map has to
  // take it out of the lobby without making it unloadable.
  it('stops offering a retired map but still resolves it', () => {
    const catalog = createMapCatalog(repositoryOf(
      storedMap(),
      storedMap({ id: 'map-2', name: 'Superseded', retiredAt: 1_700_000_000_000 }),
    ))

    expect(catalog.all().map((map) => map.id)).toEqual(['map-1'])
    expect(catalog.get('map-2')!.name).toBe('Superseded')
  })

  it('names the map it could not build', () => {
    const offBoard = { ...TEST_MAP_LAYOUT, checkpoints: [[99, 99]] as const }

    expect(() => createMapCatalog(repositoryOf(storedMap({ layout: offBoard }))))
      .toThrow('Map "Test Map" (map-1) has an invalid layout')
  })
})
