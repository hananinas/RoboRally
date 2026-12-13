import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { RobotDefinition } from '@robo-rally/game-events'
import express from 'express'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRobotRoutes } from '@/transport/http/robotRoutes'
import { FAKE_ROBOTS, fakeRobotRepository } from '../../robotRepositoryTestHelper.ts'

describe('GET /robots', () => {
  let baseUrl: string
  let server: Server
  let listed: RobotDefinition[]

  beforeEach(async () => {
    listed = [...FAKE_ROBOTS]
    server = createServer(express().use(createRobotRoutes(fakeRobotRepository(listed))))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())))

  it('serves every robot, sprite and preview size included', async () => {
    const response = await fetch(`${baseUrl}/robots`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(FAKE_ROBOTS)
  })

  it('makes a client revalidate the roster rather than trust its own copy', async () => {
    const response = await fetch(`${baseUrl}/robots`)

    expect(response.headers.get('cache-control')).toBe('no-cache')
    expect(response.headers.get('etag')).not.toBeNull()
  })

  it('picks up a robot added since the last request', async () => {
    listed.push({ ...FAKE_ROBOTS[0], id: 'scout', name: 'Scout' })

    const served = await (await fetch(`${baseUrl}/robots`)).json() as readonly RobotDefinition[]

    expect(served.map((robot) => robot.id)).toContain('scout')
  })
})
