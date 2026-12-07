import type { StoredMap } from '@/infra/MapRepository'
import { MapCatalog } from '@/maps/MapCatalog'
import { BOARD_LAYOUTS } from './fixtures/boardLayouts.ts'

export type FakeMapCatalog = Readonly<{
  catalog: MapCatalog
  add: (map: StoredMap) => void
}>

// Fakes the repository rather than the catalog, so socket tests exercise the
// real building and lookup without needing a migrated database.
export function withAddableMaps(): FakeMapCatalog {
  const stored: StoredMap[] = Object.entries(BOARD_LAYOUTS).map(([id, { name, layout }]) => ({
    id,
    name,
    icon: `icon:${id}`,
    layout,
    retiredAt: null,
    difficulty: 'Ungraded',
    gameLength: 'Ungraded',
  }))
  return {
    catalog: new MapCatalog({ loadAll: () => stored }),
    add: (map) => void stored.push(map),
  }
}

export function createFakeMapCatalog(): MapCatalog {
  return withAddableMaps().catalog
}
