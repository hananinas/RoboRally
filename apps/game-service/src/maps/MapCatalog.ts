import { createBoard, type Board } from '@/domain/game/index'
import type { MapRepository, StoredMap } from '@/infra/MapRepository'
import { logError } from '@/logger'

export type CatalogMap = Readonly<{
  id: string
  name: string
  icon: string
  difficulty: string
  gameLength: string
  board: Board
}>

export class MapCatalog {
  readonly #repository: MapRepository
  readonly #mapsById = new Map<string, CatalogMap>()
  #offered: readonly CatalogMap[] = []

  // Unguarded: a service that cannot read its maps should die rather than serve
  // an empty picker. Refreshing later is best effort.
  constructor(repository: MapRepository) {
    this.#repository = repository
    this.#load()
  }

  get offered(): readonly CatalogMap[] {
    return this.#offered
  }

  get(mapId: string): CatalogMap | undefined {
    return this.#mapsById.get(mapId)
  }

  // Picks up maps added since startup. A built board never goes stale, since a
  // layout cannot change, so this only ever builds ids it has not seen.
  refresh(): void {
    try {
      this.#load()
    } catch (error) {
      logError('Failed to refresh the map catalog', error, { source: 'mapCatalog' })
    }
  }

  #load(): void {
    const offered: CatalogMap[] = []
    for (const stored of this.#repository.loadAll()) {
      const map = this.#mapsById.get(stored.id) ?? this.#build(stored)
      if (map === undefined) continue
      this.#mapsById.set(map.id, map)
      if (stored.retiredAt === null) offered.push(map)
    }
    this.#offered = offered
  }

  #build({ id, name, icon, layout, difficulty, gameLength }: StoredMap): CatalogMap | undefined {
    try {
      return { id, name, icon, difficulty, gameLength, board: createBoard(layout) }
    } catch (error) {
      logError('Skipped a map with an invalid layout', error, { source: 'mapCatalog', mapId: id, name })
      return undefined
    }
  }
}
