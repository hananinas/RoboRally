import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { PastGame, PastGameDetail, ResumableGame } from '@robo-rally/game-events'
import express from 'express'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSessionStore, type SessionStore } from '@/auth/sessionStore'
import type { GameLibrary, StoredResumableGame } from '@/infra/GameRepository'
import type { AssemblySession } from '@/application/assembly/AssemblySession'
import { MembershipRegistry } from '@/application/MembershipRegistry'
import { API_ROOT } from '@/config'
import { createGameRoutes } from '@/transport/http/gameRoutes'
import { authCookieHeader } from '../../authTestHelper.ts'

const ME = 'user-me'

const RESUMABLE: StoredResumableGame = {
  gameId: 'resumable', name: 'Friday night', mapId: 'map-1',
  roundCount: 3, lastPlayedAt: 1_000, playerCount: 2,
}

const ATTACHED: StoredResumableGame = { ...RESUMABLE, gameId: 'attached' }

function served(game: StoredResumableGame, assembling = false): ResumableGame {
  return { ...game, assembling }
}

function fakeAssembly(gameId: string): AssemblySession {
  return { gameId, setHandlers: () => {}, announceClosed: () => {} } as unknown as AssemblySession
}

const PAST: PastGame = {
  gameId: 'past', name: 'Tuesday chaos', mapId: 'map-1',
  roundCount: 7, endedAt: 2_000, ending: 'FINISHED', won: true, winnerUsername: 'Malte',
}

const DETAIL: PastGameDetail = {
  game: PAST,
  players: [
    { username: 'Malte', robotDesignId: 'tank', colorHex: '#e55f5f', lastCheckpoint: 3, left: false, winner: true },
  ],
}

function createFakeGameLibrary() {
  return {
    loadResumableGames: vi.fn((_userId: string): readonly StoredResumableGame[] => [RESUMABLE, ATTACHED]),
    loadPastGames: vi.fn((_userId: string): readonly PastGame[] => [PAST]),
    loadPastGameDetail: vi.fn((_userId: string, _gameId: string): PastGameDetail | undefined => DETAIL),
  } satisfies GameLibrary
}

describe('the game routes', () => {
  let baseUrl: string
  let server: Server
  let sessionStore: SessionStore
  let membershipRegistry: MembershipRegistry
  let gameLibrary: ReturnType<typeof createFakeGameLibrary>

  beforeEach(async () => {
    sessionStore = createSessionStore({
      oidcClient: { refreshToken: () => Promise.reject(new Error('not used in this test')) },
      refreshBufferSeconds: 0,
    })
    membershipRegistry = new MembershipRegistry()
    gameLibrary = createFakeGameLibrary()
    server = createServer(express().use(API_ROOT, createGameRoutes({ gameLibrary, sessionStore, membershipRegistry })))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}${API_ROOT}`
  })

  afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())))

  function get(path: string, headers: Record<string, string> = {}) {
    return fetch(`${baseUrl}${path}`, { headers: { ...authCookieHeader(sessionStore, ME, 'Malte'), ...headers } })
  }

  it('refuses every route without a live session', async () => {
    for (const path of ['/games/resumable', '/games/past', '/games/past/past']) {
      const response = await fetch(`${baseUrl}${path}`)

      expect(response.status, path).toBe(401)
    }
    expect(gameLibrary.loadResumableGames).not.toHaveBeenCalled()
    expect(gameLibrary.loadPastGames).not.toHaveBeenCalled()
    expect(gameLibrary.loadPastGameDetail).not.toHaveBeenCalled()
  })

  it('serves the resumable games of the session user, less the one they are playing', async () => {
    membershipRegistry.enterMembership(ME, { kind: 'game', gameId: 'attached' })

    const response = await get('/games/resumable')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([served(RESUMABLE)])
    expect(gameLibrary.loadResumableGames).toHaveBeenCalledWith(ME)
  })

  it('keeps every resumable game while the user is only in a lobby', async () => {
    membershipRegistry.enterMembership(ME, { kind: 'lobby', lobbyId: 'lobby-1' })

    expect(await (await get('/games/resumable')).json()).toEqual([served(RESUMABLE), served(ATTACHED)])
  })

  it('marks a row whose game is being assembled', async () => {
    membershipRegistry.addAssembly(fakeAssembly('resumable'))

    expect(await (await get('/games/resumable')).json())
      .toEqual([served(RESUMABLE, true), served(ATTACHED)])
  })

  it('serves the past games of the session user', async () => {
    const response = await get('/games/past')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([PAST])
    expect(gameLibrary.loadPastGames).toHaveBeenCalledWith(ME)
  })

  it('serves one past game with its roster', async () => {
    const response = await get('/games/past/past')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(DETAIL)
    expect(gameLibrary.loadPastGameDetail).toHaveBeenCalledWith(ME, 'past')
  })

  it('answers not found for a game that is unknown, unfinished or not the user’s', async () => {
    gameLibrary.loadPastGameDetail.mockReturnValue(undefined)

    expect((await get('/games/past/whatever')).status).toBe(404)
  })

  it('keeps every list private and revalidated, answering an unchanged copy with 304', async () => {
    for (const path of ['/games/resumable', '/games/past', '/games/past/past']) {
      const response = await get(path)
      const etag = response.headers.get('etag')

      expect(response.headers.get('cache-control'), path).toBe('private, no-cache')
      expect(etag, path).not.toBeNull()

      // node:fetch adds cache-control: no-cache alongside If-None-Match, which makes
      // every response stale; max-age=0 is what a browser revalidates with.
      const revalidated = await get(path, { 'If-None-Match': etag!, 'Cache-Control': 'max-age=0' })

      expect(revalidated.status, path).toBe(304)
    }
  })
})
