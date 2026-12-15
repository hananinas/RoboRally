import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import type { StoredGame } from '@/infra/GameRepository'
import type { CatalogMap } from '@/maps/MapCatalog'
import { AssemblySession, RECONNECT_GRACE_MS } from '@/transport/socketio/AssemblySession'
import type { GameSocketServer } from '@/transport/socketio/gameServer'
import { presentAssembly } from '@/transport/socketio/presenters/assemblyPresenter'
import { EMPTY_MAP_ID } from '../../fixtures/boardLayouts.ts'
import { createTestSocketServer } from '../../gameServerTestHelper.ts'
import { createFakeMapCatalog } from '../../mapCatalogTestHelper.ts'

function storedSeat(userId: string, lastCheckpoint: number) {
  return {
    userId,
    username: `name-${userId}`,
    colorHex: '#e55f5f',
    robotDesignId: 'tank',
    player: {
      playerId: `player-${userId}`,
      position: { x: 1, y: 2 },
      orientation: 'NORTH' as const,
      lastCheckpoint,
      energy: 5,
      hand: [],
      deck: { drawPile: [], discardPile: [] },
    },
  }
}

const STORED_GAME: StoredGame = {
  id: 'game-1',
  name: 'Friday night',
  mapId: EMPTY_MAP_ID,
  completedRounds: 4,
  seats: [storedSeat('user-red', 2), storedSeat('user-blue', 1)],
  energyCubes: [],
}

describe('AssemblySession', () => {
  let io: GameSocketServer
  let map: CatalogMap
  let session: AssemblySession
  let closed: Mock

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    io = createTestSocketServer()
    map = createFakeMapCatalog().requireMap(EMPTY_MAP_ID)._unsafeUnwrap()
    session = new AssemblySession(io, STORED_GAME, map, 'user-red')
    closed = vi.fn()
    session.setHandlers({ onUnattended: closed })
  })

  afterEach(() => {
    void io.close()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('seats every stored member with nobody connected', () => {
    const assembly = presentAssembly(session)

    expect(assembly).toMatchObject({
      gameId: 'game-1',
      name: 'Friday night',
      mapId: EMPTY_MAP_ID,
      roundCount: 4,
      ownerUserId: 'user-red',
    })
    expect(assembly.seats).toEqual([
      { userId: 'user-red', username: 'name-user-red', robotDesignId: 'tank', colorHex: '#e55f5f', lastCheckpoint: 2, presence: 'ABSENT' },
      { userId: 'user-blue', username: 'name-user-blue', robotDesignId: 'tank', colorHex: '#e55f5f', lastCheckpoint: 1, presence: 'ABSENT' },
    ])
  })

  it('binds a stored seat to a connection', () => {
    expect(session.attach('user-red', 'connection-red')._unsafeUnwrap()).toBeUndefined()

    expect(session.presenceOf('user-red')).toBe('CONNECTED')
    expect(session.requireActiveSeat('user-red', 'connection-red').isOk()).toBe(true)
  })

  it('refuses a second connection of a member who already holds their seat', () => {
    session.attach('user-red', 'connection-red')._unsafeUnwrap()

    expect(session.attach('user-red', 'connection-red-tab-2')._unsafeUnwrapErr()).toBe('ALREADY_HAS_MEMBERSHIP')
    expect(session.requireActiveSeat('user-red', 'connection-red-tab-2').isErr()).toBe(true)
  })

  it('refuses a user who holds no stored seat', () => {
    expect(session.attach('user-green', 'connection-green')._unsafeUnwrapErr()).toBe('INTERNAL_ERROR')
    expect(session.presenceOf('user-green')).toBe('ABSENT')
  })

  it('frees the seat when a member disconnects, keeping them on the roster', () => {
    session.attach('user-red', 'connection-red')._unsafeUnwrap()

    session.markDisconnected('user-red', 'connection-red')

    expect(session.presenceOf('user-red')).toBe('RECONNECTING')
    expect(presentAssembly(session).seats.map((seat) => seat.userId)).toEqual(['user-red', 'user-blue'])
  })

  it('keeps a disconnected owner while their seat is still being kept', () => {
    session.attach('user-red', 'connection-red')._unsafeUnwrap()
    session.attach('user-blue', 'connection-blue')._unsafeUnwrap()

    session.markDisconnected('user-red', 'connection-red')

    expect(session.ownerUserId).toBe('user-red')
    expect(session.anyReconnecting()).toBe(true)
  })

  it('hands ownership on once it stops waiting for the owner', () => {
    session.attach('user-red', 'connection-red')._unsafeUnwrap()
    session.attach('user-blue', 'connection-blue')._unsafeUnwrap()
    session.markDisconnected('user-red', 'connection-red')

    vi.advanceTimersByTime(RECONNECT_GRACE_MS)

    expect(session.presenceOf('user-red')).toBe('ABSENT')
    expect(session.ownerUserId).toBe('user-blue')
    expect(session.anyReconnecting()).toBe(false)
  })

  it('stops waiting for a member who comes back in time', () => {
    session.attach('user-red', 'connection-red')._unsafeUnwrap()
    session.markDisconnected('user-red', 'connection-red')

    vi.advanceTimersByTime(RECONNECT_GRACE_MS / 2)
    session.attach('user-red', 'connection-red')._unsafeUnwrap()
    vi.advanceTimersByTime(RECONNECT_GRACE_MS)

    expect(session.presenceOf('user-red')).toBe('CONNECTED')
    expect(closed).not.toHaveBeenCalled()
  })

  it('asks to be closed once it stops waiting for the last member', () => {
    session.attach('user-red', 'connection-red')._unsafeUnwrap()
    session.markDisconnected('user-red', 'connection-red')

    vi.advanceTimersByTime(RECONNECT_GRACE_MS - 1)
    expect(closed).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)

    expect(session.isUnattended()).toBe(true)
    expect(closed).toHaveBeenCalledOnce()
  })

  it('does not ask to be closed while another member is still connected', () => {
    session.attach('user-red', 'connection-red')._unsafeUnwrap()
    session.attach('user-blue', 'connection-blue')._unsafeUnwrap()

    session.markDisconnected('user-red', 'connection-red')
    vi.advanceTimersByTime(RECONNECT_GRACE_MS)

    expect(session.isUnattended()).toBe(false)
    expect(closed).not.toHaveBeenCalled()
  })

  it('takes ownership for a member who attaches while the owner is absent', () => {
    session.attach('user-red', 'connection-red')._unsafeUnwrap()
    session.markDisconnected('user-red', 'connection-red')
    vi.advanceTimersByTime(RECONNECT_GRACE_MS)

    session.attach('user-blue', 'connection-blue')._unsafeUnwrap()

    expect(session.ownerUserId).toBe('user-blue')
  })
})
