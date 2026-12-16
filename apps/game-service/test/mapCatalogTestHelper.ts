import { err, ok } from 'neverthrow'
import type { BoardLayout } from '@/domain/game/index'
import type { MapRepository } from '@/infra/MapRepository'
import { MapCatalog } from '@/infra/MapCatalog'
import { BOARD_LAYOUTS } from './fixtures/boardLayouts.ts'

export type FakeMap = Readonly<{
  id: string
  name: string
  icon: string
  layout: BoardLayout
  retiredAt: number | null
  difficulty: string
  gameLength: string
}>

export type FakeMapCatalog = Readonly<{
  catalog: MapCatalog
  add: (map: FakeMap) => void
}>

export function fakeMapRepository(stored: readonly FakeMap[]): MapRepository {
  return {
    loadIndex: () => stored.map(({ id, name, retiredAt, difficulty, gameLength }) => ({
      id, name, retiredAt, difficulty, gameLength,
    })),
    load: (id) => {
      const map = stored.find((candidate) => candidate.id === id)
      return map === undefined ? err('is no longer stored') : ok({ icon: map.icon, layout: map.layout })
    },
  }
}

// Fakes the repository rather than the catalog, so socket tests exercise the
// real building and lookup without needing a migrated database.
export function withAddableMaps(): FakeMapCatalog {
  const stored: FakeMap[] = Object.entries(BOARD_LAYOUTS).map(([id, { name, layout }]) => ({
    id,
    name,
    icon: `icon:${id}`,
    layout,
    retiredAt: null,
    difficulty: 'Ungraded',
    gameLength: 'Ungraded',
  }))
  return {
    catalog: MapCatalog.load(fakeMapRepository(stored)),
    add: (map) => void stored.push(map),
  }
}

export function createFakeMapCatalog(): MapCatalog {
  return withAddableMaps().catalog
}
