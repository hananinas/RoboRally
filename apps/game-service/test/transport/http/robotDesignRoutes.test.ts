import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { RobotDesign } from '@robo-rally/game-events'
import express from 'express'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { API_ROOT } from '@/config'
import { createRobotDesignRoutes } from '@/transport/http/robotDesignRoutes'
import { FAKE_ROBOT_DESIGNS, fakeRobotDesignRepository } from '../../robotDesignRepositoryTestHelper.ts'

describe('GET /robot-designs', () => {
  let baseUrl: string
  let server: Server
  let listed: RobotDesign[]

  beforeEach(async () => {
    listed = [...FAKE_ROBOT_DESIGNS]
    server = createServer(express().use(API_ROOT, createRobotDesignRoutes(fakeRobotDesignRepository(listed))))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}${API_ROOT}`
  })

  afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())))

  it('serves every design, sprite and preview size included', async () => {
    const response = await fetch(`${baseUrl}/robot-designs`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(FAKE_ROBOT_DESIGNS)
  })

  it('makes a client revalidate the roster rather than trust its own copy', async () => {
    const response = await fetch(`${baseUrl}/robot-designs`)

    expect(response.headers.get('cache-control')).toBe('no-cache')
    expect(response.headers.get('etag')).not.toBeNull()
  })

  it('picks up a design added since the last request', async () => {
    listed.push({ ...FAKE_ROBOT_DESIGNS[0], id: 'scout', name: 'Scout' })

    const served = await (await fetch(`${baseUrl}/robot-designs`)).json() as readonly RobotDesign[]

    expect(served.map((design) => design.id)).toContain('scout')
  })
})
