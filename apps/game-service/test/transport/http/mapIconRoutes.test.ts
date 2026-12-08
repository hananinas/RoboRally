import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MapCatalog } from '@/maps/MapCatalog'
import { createMapIconRoutes } from '@/transport/http/mapIconRoutes'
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
    ...overrides,
  }
}

describe('GET /maps/:mapId/icon', () => {
  let baseUrl: string
  let server: Server

  beforeAll(async () => {
    const catalog = MapCatalog.load(fakeMapRepository([
      storedMap(),
      storedMap({ id: 'retired-map', name: 'Retired Map', layout: EMPTY_MAP_LAYOUT, retiredAt: 1_700_000_000_000 }),
      storedMap({ id: 'bad-icon', name: 'Bad Icon', icon: 'not-a-data-uri' }),
    ]))
    server = createServer(createMapIconRoutes(catalog))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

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
