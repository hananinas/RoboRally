/*
 * Author: Malte Janssen - s254294
 */

import { err, ok, type Result } from 'neverthrow'
import { createBoard, type Board } from '@/domain/game/index'
import type { MapIndexEntry, MapRepository } from '@/infra/MapRepository'
import { logError } from '@/logger'

export type CatalogMap = Readonly<{
  id: string
  name: string
  icon: string
  difficulty: string
  gameLength: string
  retired: boolean
  board: Board
}>

export class MapCatalog {
  readonly #repository: MapRepository
  readonly #mapsById = new Map<string, CatalogMap>()
  readonly #defective = new Set<string>()
  #all: readonly CatalogMap[] = []
  #offered: readonly CatalogMap[] = []

  private constructor(repository: MapRepository) {
    this.#repository = repository
  }

  static load(repository: MapRepository): MapCatalog {
    const catalog = new MapCatalog(repository)
    catalog.#load()
    if (catalog.#mapsById.size === 0) {
      throw new Error('No usable map: every stored map is missing or unreadable')
    }
    return catalog
  }

  get all(): readonly CatalogMap[] {
    return this.#all
  }

  get offered(): readonly CatalogMap[] {
    return this.#offered
  }

  requireMap(mapId: string): Result<CatalogMap, 'NOT_IN_CATALOG'> {
    const map = this.#mapsById.get(mapId)
    return map === undefined ? err('NOT_IN_CATALOG') : ok(map)
  }

  requireOfferedMap(mapId: string): Result<CatalogMap, 'NOT_OFFERED'> {
    const map = this.#offered.find((candidate) => candidate.id === mapId)
    return map === undefined ? err('NOT_OFFERED') : ok(map)
  }

  refresh(): void {
    try {
      this.#load()
    } catch (error) {
      logError('Failed to refresh the map catalog', error, { source: 'mapCatalog' })
    }
  }

  #load(): void {
    const all: CatalogMap[] = []
    const offered: CatalogMap[] = []
    for (const entry of this.#repository.loadIndex()) {
      if (this.#defective.has(entry.id)) continue
      const built = this.#mapsById.get(entry.id) ?? this.#build(entry)
      if (built === undefined) continue
      const map = { ...built, retired: entry.retiredAt !== null }
      this.#mapsById.set(map.id, map)
      all.push(map)
      if (!map.retired) offered.push(map)
    }
    this.#all = all
    this.#offered = offered
  }

  #build(entry: MapIndexEntry): CatalogMap | undefined {
    const content = this.#repository.load(entry.id)
    if (content.isErr()) {
      this.#reject(entry, new Error(content.error))
      return undefined
    }
    try {
      const map = {
        id: entry.id,
        name: entry.name,
        icon: content.value.icon,
        difficulty: entry.difficulty,
        gameLength: entry.gameLength,
        retired: entry.retiredAt !== null,
        board: createBoard(content.value.layout),
      }
      this.#mapsById.set(map.id, map)
      return map
    } catch (error) {
      this.#reject(entry, error)
      return undefined
    }
  }

  #reject(entry: MapIndexEntry, cause: unknown): void {
    this.#defective.add(entry.id)
    logError('Skipped an unusable map', cause, { source: 'mapCatalog', mapId: entry.id, name: entry.name })
  }
}
