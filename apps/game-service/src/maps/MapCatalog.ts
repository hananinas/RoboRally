import { createBoard, type Board } from '@/domain/game/index'
import type { MapRepository, StoredMap } from '@/infra/MapRepository'

export type CatalogMap = Readonly<{
  id: string
  name: string
  icon: string
  board: Board
}>

export type MapCatalog = Readonly<{
  // The maps a lobby may be opened on: everything still offered.
  all: () => readonly CatalogMap[]
  // Any map that can still be loaded, including retired ones, because a stored
  // game is rebuilt on the layout it was played on.
  get: (mapId: string) => CatalogMap | undefined
}>

function build({ id, name, icon, layout }: StoredMap): CatalogMap {
  try {
    return { id, name, icon, board: createBoard(layout) }
  } catch (error) {
    throw new Error(`Map "${name}" (${id}) has an invalid layout`, { cause: error })
  }
}

// One board per map, shared by every game on it: anything a game changes about a
// space belongs to the game, not here. Building every map up front also fails a
// malformed one at startup rather than on lobby.start.
export function createMapCatalog(repository: MapRepository): MapCatalog {
  const stored = repository.loadAll()
  const mapsById = new Map(stored.map((map) => [map.id, build(map)]))
  const offered = stored.filter((map) => map.retiredAt === null).map((map) => mapsById.get(map.id)!)

  return {
    all: () => offered,
    get: (mapId) => mapsById.get(mapId),
  }
}
