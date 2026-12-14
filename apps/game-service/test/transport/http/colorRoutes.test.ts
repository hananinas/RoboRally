import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { ColorOption } from '@robo-rally/game-events'
import express from 'express'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { API_ROOT } from '@/config'
import { createColorRoutes } from '@/transport/http/colorRoutes'
import { fakeColorRepository } from '../../colorRepositoryTestHelper.ts'

describe('GET /colors', () => {
  let baseUrl: string
  let server: Server
  let offered: ColorOption[]

  beforeEach(async () => {
    offered = [{ hex: '#4d8deb', name: 'Blue' }, { hex: '#e55f5f', name: 'Red' }]
    server = createServer(express().use(API_ROOT, createColorRoutes(fakeColorRepository(offered))))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}${API_ROOT}`
  })

  afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())))

  it('names every colour it offers', async () => {
    const response = await fetch(`${baseUrl}/colors`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([
      { hex: '#4d8deb', name: 'Blue' },
      { hex: '#e55f5f', name: 'Red' },
    ])
  })

  it('makes a client revalidate the palette rather than trust its own copy', async () => {
    const response = await fetch(`${baseUrl}/colors`)

    expect(response.headers.get('cache-control')).toBe('no-cache')
    expect(response.headers.get('etag')).not.toBeNull()
  })

  it('picks up a colour added since the last request', async () => {
    offered.push({ hex: '#ffc107', name: 'Yellow' })

    const listed = await (await fetch(`${baseUrl}/colors`)).json() as readonly ColorOption[]

    expect(listed.map((color) => color.name)).toContain('Yellow')
  })
})
