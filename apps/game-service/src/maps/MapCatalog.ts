import { createBoard, type Board } from '@/domain/game/index'
import type { MapIndexEntry, MapRepository } from '@/infra/MapRepository'
import { logError } from '@/logger'

export type CatalogMap = Readonly<{
  id: string
  name: string
  icon: string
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
    for (const entry of this.#repository.loadIndex()) {
      const map = this.#mapsById.get(entry.id) ?? this.#build(entry)
      if (map === undefined) continue
      if (entry.retiredAt === null) offered.push(map)
    }
    this.#offered = offered
  }

  #build(entry: MapIndexEntry): CatalogMap | undefined {
    const content = this.#repository.load(entry.id)
    if (content === undefined) return undefined
    try {
      const map = { id: entry.id, name: entry.name, icon: content.icon, board: createBoard(content.layout) }
      this.#mapsById.set(map.id, map)
      return map
    } catch (error) {
      logError('Skipped a map with an invalid layout', error, { source: 'mapCatalog', mapId: entry.id, name: entry.name })
      return undefined
    }
  }
}
