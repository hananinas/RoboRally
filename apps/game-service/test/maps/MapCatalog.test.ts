import { describe, expect, it } from 'vitest'
import { createBoard } from '@/domain/game/index'
import { boardMaps } from '@/domain/game/board/boardMaps'
import type { MapRepository, StoredMap } from '@/infra/MapRepository'
import { createMapCatalog } from '@/maps/MapCatalog'

function storedMap(overrides: Partial<StoredMap> = {}): StoredMap {
  return {
    id: 'map-1',
    name: 'Test Map',
    icon: 'data:image/svg+xml;base64,aaa',
    layout: boardMaps['test-map'],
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
      storedMap({ id: 'map-2', name: 'Empty Map', layout: boardMaps['empty-map'] }),
    ))

    expect(catalog.all().map((map) => map.name)).toEqual(['Test Map', 'Empty Map'])
    expect(catalog.get('map-1')!.board).toEqual(createBoard(boardMaps['test-map']))
    expect(catalog.get('map-2')!.board).toEqual(createBoard(boardMaps['empty-map']))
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
    const offBoard = { ...boardMaps['test-map'], checkpoints: [[99, 99]] as const }

    expect(() => createMapCatalog(repositoryOf(storedMap({ layout: offBoard }))))
      .toThrow('Map "Test Map" (map-1) has an invalid layout')
  })
})
