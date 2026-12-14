import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { API_ROOT } from '@/config'
import { createColorRoutes } from '@/transport/http/colorRoutes'
import { createNotFoundRoutes } from '@/transport/http/notFoundRoutes'
import { fakeColorRepository } from '../../colorRepositoryTestHelper.ts'

describe('an API path that is not routed', () => {
  let baseUrl: string
  let server: Server

  beforeEach(async () => {
    server = createServer(express()
      .use(API_ROOT, createColorRoutes(fakeColorRepository([{ hex: '#e55f5f', name: 'Red' }])))
      .use(API_ROOT, createNotFoundRoutes()))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())))

  it('answers 404 as JSON rather than falling through to the client', async () => {
    const response = await fetch(`${baseUrl}${API_ROOT}/colours`)

    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toMatch(/application\/json/)
    expect(await response.json()).toEqual({ error: 'NOT_FOUND' })
  })

  it('leaves a routed path alone', async () => {
    const response = await fetch(`${baseUrl}${API_ROOT}/colors`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([{ hex: '#e55f5f', name: 'Red' }])
  })
})
