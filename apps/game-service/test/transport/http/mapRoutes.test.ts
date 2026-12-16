import { createServer, type Server } from 'node:http'
import express from 'express'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { API_ROOT } from '@/config'
import { MapCatalog } from '@/infra/MapCatalog'
import { createMapRoutes } from '@/transport/http/mapRoutes'
import { EMPTY_MAP_LAYOUT, TEST_MAP_LAYOUT } from '../../fixtures/boardLayouts.ts'
import { fakeMapRepository, type FakeMap } from '../../mapCatalogTestHelper.ts'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>'

function storedMap(overrides: Partial<FakeMap> = {}): FakeMap {
  return {
    id: 'offered-map',
    name: 'Offered Map',
    icon: `data:image/svg+xml;base64,${Buffer.from(SVG).toString('base64')}`,
    layout: TEST_MAP_LAYOUT,
    retiredAt: null,
    difficulty: 'Beginner',
    gameLength: 'Short',
    ...overrides,
  }
}

describe('the map routes', () => {
  let baseUrl: string
  let server: Server
  let stored: FakeMap[]

  beforeEach(async () => {
    stored = [
      storedMap(),
      storedMap({ id: 'retired-map', name: 'Retired Map', layout: EMPTY_MAP_LAYOUT, retiredAt: 1_700_000_000_000 }),
      storedMap({ id: 'bad-icon', name: 'Bad Icon', icon: 'not-a-data-uri' }),
    ]
    server = createServer(express().use(API_ROOT, createMapRoutes(MapCatalog.load(fakeMapRepository(stored)))))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}${API_ROOT}`
  })

  afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())))

  it('lists every map with its grades, board size and checkpoint count, but without its icon', async () => {
    const response = await fetch(`${baseUrl}/maps`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([
      {
        id: 'offered-map', name: 'Offered Map', difficulty: 'Beginner', gameLength: 'Short',
        width: 16, height: 15, checkpointCount: 2, retired: false,
      },
      {
        id: 'retired-map', name: 'Retired Map', difficulty: 'Beginner', gameLength: 'Short',
        width: 21, height: 15, checkpointCount: 2, retired: true,
      },
      {
        id: 'bad-icon', name: 'Bad Icon', difficulty: 'Beginner', gameLength: 'Short',
        width: 16, height: 15, checkpointCount: 2, retired: false,
      },
    ])
  })

  // A game may have been played on a map that is no longer offered, so its name
  // still has to be resolvable.
  it('marks a retired map rather than leaving it out', async () => {
    const listed = await (await fetch(`${baseUrl}/maps`)).json() as readonly { id: string; retired: boolean }[]

    expect(listed.find((map) => map.id === 'retired-map')?.retired).toBe(true)
    expect(listed.filter((map) => !map.retired).map((map) => map.id)).toEqual(['offered-map', 'bad-icon'])
  })

  // Maps can be written straight into the database, so a listing has to go and
  // look rather than answer from what the catalogue read at startup.
  it('picks up a map added since the last listing', async () => {
    stored.push(storedMap({ id: 'late-map', name: 'Late Map', layout: EMPTY_MAP_LAYOUT }))

    const listed = await (await fetch(`${baseUrl}/maps`)).json() as readonly { id: string }[]

    expect(listed.map((map) => map.id)).toContain('late-map')
  })

  it('makes a client revalidate the listing rather than trust its own copy', async () => {
    const response = await fetch(`${baseUrl}/maps`)

    expect(response.headers.get('cache-control')).toBe('no-cache')
    expect(response.headers.get('etag')).not.toBeNull()
  })

  it('serves the icon as the image it was stored as', async () => {
    const response = await fetch(`${baseUrl}/maps/offered-map/icon`)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('image/svg+xml')
    expect(await response.text()).toBe(SVG)
  })

  it('lets a client cache the icon and revalidate it', async () => {
    const response = await fetch(`${baseUrl}/maps/offered-map/icon`)

    expect(response.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(response.headers.get('etag')).not.toBeNull()
  })

  // A lobby can sit on a map retired after it was created, so its icon has to
  // stay reachable even though the picker no longer offers it.
  it('serves the icon of a retired map', async () => {
    const response = await fetch(`${baseUrl}/maps/retired-map/icon`)

    expect(response.status).toBe(200)
    expect(await response.text()).toBe(SVG)
  })

  it('has nothing for a map it does not hold', async () => {
    expect((await fetch(`${baseUrl}/maps/absent-map/icon`)).status).toBe(404)
  })

  it('refuses to guess at an icon it cannot decode', async () => {
    expect((await fetch(`${baseUrl}/maps/bad-icon/icon`)).status).toBe(500)
  })
})
