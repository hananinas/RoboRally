import { createMapCatalog, type MapCatalog } from '@/maps/MapCatalog'
import { BOARD_LAYOUTS } from './fixtures/boardLayouts.ts'

// Fakes the repository rather than the catalog, so socket tests exercise the
// real building and lookup without needing a migrated database.
export function createFakeMapCatalog(): MapCatalog {
  return createMapCatalog({
    loadAll: () => Object.entries(BOARD_LAYOUTS).map(([id, { name, layout }]) => ({
      id,
      name,
      icon: `icon:${id}`,
      layout,
      retiredAt: null,
    })),
  })
}
