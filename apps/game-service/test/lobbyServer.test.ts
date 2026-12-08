import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { ClientToServerEvents, GameInitialization, LobbyState, ServerToClientEvents } from '@robo-rally/game-events'
import { io, type Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import * as GameFactory from '@/domain/game/GameFactory'
import { BOARD_LAYOUTS, EMPTY_MAP_ID, EMPTY_MAP_LAYOUT, TEST_MAP_ID } from './fixtures/boardLayouts.ts'
import { findRobotDefinition, robotCatalog } from '@/domain/game/robotCatalog'
import { createGameSocketServer, type GameSocketServer } from '@/transport/socketio/gameServer'
import { createFakeGameRepository } from './repositoryTestHelper.ts'
import { withAddableMaps, type FakeMapCatalog } from './mapCatalogTestHelper.ts'
import { createSessionStore, type SessionStore } from '@/auth/sessionStore'
import { authCookieHeader } from './authTestHelper.ts'

type Client = Socket<ServerToClientEvents, ClientToServerEvents>
describe('lobby lifecycle over Socket.IO', () => {
  let server: GameSocketServer
  let sessionStore: SessionStore
  let url: string
  let clients: Client[]
  let maps: FakeMapCatalog
  let createGame: MockInstance<typeof GameFactory.createGame>
  beforeEach(async () => {
    clients = []
    createGame = vi.spyOn(GameFactory, 'createGame')
    const http = createServer()
    sessionStore = createSessionStore({ oidcClient: { refreshToken: vi.fn() }, refreshBufferSeconds: 0 })
    maps = withAddableMaps()
    server = createGameSocketServer(http, sessionStore, createFakeGameRepository(), maps.catalog)
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`
  })
  afterEach(async () => {
    for (const client of clients) client.disconnect()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    vi.restoreAllMocks()
  })
  async function connect(username: string): Promise<Client> {
    const client: Client = io(url, {
      autoConnect: false, transports: ['websocket'], reconnection: false, ackTimeout: 1000,
      extraHeaders: authCookieHeader(sessionStore, username, username),
    })
    clients.push(client)
    const connected = new Promise<void>((resolve) => client.once('connect', resolve))
    client.connect()
    await connected
    return client
  }
  async function create(client: Client, mapId: string = TEST_MAP_ID): Promise<LobbyState> {
    const result = await client.emitWithAck('lobby.create', { mapId })
    if (result.outcome !== 'LOBBY_JOINED') throw new Error(result.outcome)
    return result.lobby
  }
  function started(client: Client): Promise<GameInitialization> {
    return new Promise((resolve) => client.once('game.started', ({ initialization }) => resolve(initialization)))
  }
  async function disconnect(client: Client) {
    const closed = new Promise((resolve) => server.sockets.sockets.get(client.id!)!.once('disconnect', resolve))
    client.disconnect()
    await closed
  }
  async function disconnectUntilExpiry(client: Client, whileReserved?: () => Promise<void>) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      await disconnect(client)
      vi.advanceTimersByTime(9_999)
      await whileReserved?.()
      vi.advanceTimersByTime(1)
    } finally {
      vi.useRealTimers()
    }
  }
  it('validates requests without allocating games or rooms', async () => {
    const client = await connect('Bence')
    const raw = client.emitWithAck.bind(client) as (event: string, payload: unknown) => Promise<unknown>
    expect(await raw('lobby.create', { unexpected: 'Custom' })).toEqual({ outcome: 'INVALID_REQUEST' })
    expect(await raw('lobby.create', { mapId: 'not-a-uuid' })).toEqual({ outcome: 'INVALID_REQUEST' })
    expect(await raw('lobby.create', { mapId: '00000000-0000-4000-8000-000000000000' }))
      .toEqual({ outcome: 'INVALID_REQUEST' })
    expect(await raw('lobby.create', { name: '   ' })).toEqual({ outcome: 'INVALID_REQUEST' })
    expect(await raw('lobby.create', { name: 'x'.repeat(51) })).toEqual({ outcome: 'INVALID_REQUEST' })
    expect(await raw('lobby.join', { lobbyId: 'invalid' })).toEqual({ outcome: 'INVALID_REQUEST' })
    const listed = await client.emitWithAck('lobby.list', {})
    if (listed.outcome !== 'LOBBIES_FOUND') throw new Error(listed.outcome)
    expect(listed.lobbies).toEqual([])
    expect(listed.maps).toEqual(Object.entries(BOARD_LAYOUTS).map(([mapId, { name }]) => ({
      id: mapId, name, icon: `icon:${mapId}`,
    })))
    expect(listed.robots).toEqual(robotCatalog)
    expect(new Set(listed.robots.map((robot) => robot.id)).size).toBe(listed.robots.length)
    expect(createGame).not.toHaveBeenCalled()
    expect(server.sockets.sockets.get(client.id!)!.rooms).toEqual(new Set([client.id]))
  })
  it('creates only a waiting room, accepts duplicate creates/joins, and restricts the owning connection', async () => {
    const owner = await connect('Owner')
    const lobby = await create(owner)
    expect(lobby.name).toMatch(/^Lobby /)
    expect(lobby.map.id).toBe(TEST_MAP_ID)
    expect(await create(owner)).toEqual(lobby)
    expect(server.sockets.sockets.get(owner.id!)!.rooms).toEqual(new Set([owner.id, `lobby:${lobby.lobbyId}`]))
    expect(await owner.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })).toEqual({ outcome: 'LOBBY_JOINED', lobby })
    const duplicate = await connect('Owner')
    expect(await duplicate.emitWithAck('lobby.create', { mapId: TEST_MAP_ID })).toEqual({ outcome: 'ALREADY_HAS_MEMBERSHIP' })
    expect(await duplicate.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })).toEqual({ outcome: 'ALREADY_HAS_MEMBERSHIP' })
    expect(await duplicate.emitWithAck('lobby.start', {})).toEqual({ outcome: 'NOT_A_MEMBER' })
    expect(createGame).not.toHaveBeenCalled()
  })
  it('uses the creator-provided lobby name', async () => {
    const owner = await connect('Owner')
    const result = await owner.emitWithAck('lobby.create', { mapId: EMPTY_MAP_ID, name: 'Friday Night' })
    if (result.outcome !== 'LOBBY_JOINED') throw new Error(result.outcome)
    expect(result.lobby.name).toBe('Friday Night')
    expect(result.lobby.map.id).toBe(EMPTY_MAP_ID)
    expect(result.lobby.map.name).toBe(BOARD_LAYOUTS[EMPTY_MAP_ID].name)
  })
  it('stores the lobby name trimmed, within the length limit', async () => {
    const owner = await connect('Padder')
    const result = await owner.emitWithAck('lobby.create', { mapId: EMPTY_MAP_ID, name: `  ${'x'.repeat(50)}  ` })
    if (result.outcome !== 'LOBBY_JOINED') throw new Error(result.outcome)
    expect(result.lobby.name).toBe('x'.repeat(50))
  })
  it('stores the selected robot and notifies other lobby members without echoing to the sender', async () => {
    const owner = await connect('Owner')
    const lobby = await create(owner)
    const other = await connect('Other')
    await other.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })

    const updated = new Promise<LobbyState>((resolve) => {
      const receiveUpdate = ({ lobby: state }: { lobby: LobbyState }) => {
        if (state.players.some((player) => player.robotSpriteId === 'fork-clamp')) {
          owner.off('lobby.updated', receiveUpdate)
          resolve(state)
        }
      }
      owner.on('lobby.updated', receiveUpdate)
    })
    const senderUpdates = vi.fn()
    other.on('lobby.updated', senderUpdates)
    expect(findRobotDefinition('fork-clamp')).toBeDefined()
    const result = await other.emitWithAck('lobby.selectRobot', { robotSpriteId: 'fork-clamp' })
    expect(result).toMatchObject({ outcome: 'ROBOT_SELECTED', lobby: { players: [
      { userId: lobby.ownerUserId, robotSpriteId: 'tank' },
      { userId: expect.any(String), robotSpriteId: 'fork-clamp' },
    ] } })
    if (result.outcome !== 'ROBOT_SELECTED') throw new Error(result.outcome)
    expect(await updated).toEqual(result.lobby)
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(senderUpdates).not.toHaveBeenCalled()
    other.off('lobby.updated', senderUpdates)
    expect(await other.emitWithAck('membership.get', {})).toMatchObject({
      outcome: 'IN_LOBBY',
      lobby: { players: [{ robotSpriteId: 'tank' }, { robotSpriteId: 'fork-clamp' }] },
    })

    const ownerStarted = started(owner)
    const otherStarted = started(other)
    expect(await owner.emitWithAck('lobby.start', {})).toMatchObject({ outcome: 'STARTED' })
    const [ownerGame, otherGame] = await Promise.all([ownerStarted, otherStarted])
    expect(ownerGame.state.robots.find(({ robotId }) => robotId === ownerGame.assignment.robotId)?.robotSpriteId).toBe('tank')
    expect(otherGame.state.robots.find(({ robotId }) => robotId === otherGame.assignment.robotId)?.robotSpriteId).toBe('fork-clamp')

    const raw = other.emitWithAck.bind(other) as (event: string, payload: unknown) => Promise<unknown>
    expect(await raw('lobby.selectRobot', { robotSpriteId: 'unknown-robot' })).toEqual({ outcome: 'INVALID_REQUEST' })
  })
  it.each(['leave', 'disconnect'] as const)('updates the roster and owner on %s without notifying other lobbies', async (departure) => {
    const owner = await connect('Owner')
    const lobby = await create(owner)
    const first = lobby.players[0]!
    expect(first).toEqual({ userId: lobby.ownerUserId, username: 'Owner', robotSpriteId: 'tank', colorHex: expect.any(String), connected: true })
    expect(lobby.players).toHaveLength(lobby.playerCount)
    const outsider = await connect('Outsider')
    await create(outsider)
    const foreignUpdates = vi.fn()
    outsider.on('lobby.updated', foreignUpdates)

    const other = await connect('Other')
    const joined = new Promise<LobbyState>((resolve) => owner.once('lobby.updated', ({ lobby: state }) => resolve(state)))
    const result = await other.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })
    if (result.outcome !== 'LOBBY_JOINED') throw new Error(result.outcome)
    const roster = result.lobby
    expect(await joined).toEqual(roster)
    expect(roster.players).toEqual([
      first, { userId: expect.any(String), username: 'Other', robotSpriteId: 'tank', colorHex: expect.any(String), connected: true },
    ])
    expect(roster.playerCount).toBe(2)
    expect(await other.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })).toEqual(result)
    expect(await other.emitWithAck('membership.get', {})).toEqual({ outcome: 'IN_LOBBY', lobby: roster, user: { userId: 'Other', username: 'Other' } })
    const listed = await outsider.emitWithAck('lobby.list', {})
    if (listed.outcome !== 'LOBBIES_FOUND') throw new Error(listed.outcome)
    expect(listed.lobbies.find(({ lobbyId }) => lobbyId === lobby.lobbyId)).toEqual({
      lobbyId: lobby.lobbyId, name: lobby.name, map: lobby.map,
      playerCount: 2, maxPlayers: 6,
    })

    const nextUpdate = () => new Promise<LobbyState>((resolve) => other.once('lobby.updated', ({ lobby: state }) => resolve(state)))
    const departed = { ...roster, ownerUserId: roster.players[1]!.userId, playerCount: 1, players: [roster.players[1]!] }
    if (departure === 'leave') {
      const left = nextUpdate()
      await owner.emitWithAck('lobby.leave', {})
      expect(await left).toEqual(departed)
    } else {
      // The remaining member must be told the seat is being held, not just see it vanish later.
      const held = nextUpdate()
      let left: Promise<LobbyState> | undefined
      await disconnectUntilExpiry(owner, async () => {
        expect(await held).toMatchObject({
          playerCount: 2,
          players: [{ username: 'Owner', connected: false }, { username: 'Other', connected: true }],
        })
        left = nextUpdate()
      })
      expect(await left!).toEqual(departed)
    }
    await outsider.emitWithAck('membership.get', {})
    expect(foreignUpdates).not.toHaveBeenCalled()
  })
  it('enforces six members, including idempotent rejoin at capacity', async () => {
    const owner = await connect('0')
    const lobby = await create(owner)
    for (let index = 1; index < 6; index++) {
      const client = await connect(String(index))
      expect((await client.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })).outcome).toBe('LOBBY_JOINED')
    }
    expect((await owner.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })).outcome).toBe('LOBBY_JOINED')
    const extra = await connect('Extra')
    expect(await extra.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })).toEqual({ outcome: 'LOBBY_FULL' })
    const ready = started(owner)
    await owner.emitWithAck('lobby.start', {})
    expect(new Set((await ready).state.robots.map((robot) => robot.colour)).size).toBe(6)
  })
  it('starts only for the owner, moves all members, and sends only their own hand', async () => {
    const owner = await connect('Owner')
    const lobby = await create(owner)
    const other = await connect('Other')
    await other.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })
    expect(await other.emitWithAck('lobby.start', {})).toEqual({ outcome: 'NOT_LOBBY_OWNER' })
    const initializations = [started(owner), started(other)]
    const result = await owner.emitWithAck('lobby.start', {})
    expect(result.outcome).toBe('STARTED')
    const [first, second] = await Promise.all(initializations)
    expect(first.state).toEqual(second.state)
    expect(new Set(first.state.robots.map((robot) => robot.colour)).size).toBe(2)
    expect(first.state.players.map((player) => player.username)).toEqual(['Owner', 'Other'])
    expect(first.hand).toHaveLength(9)
    expect(second.hand.every((card) => !first.hand.some((own) => own.id === card.id))).toBe(true)
    for (const [client, initialization] of [[owner, first], [other, second]] as const) {
      expect(server.sockets.sockets.get(client.id!)!.rooms).toEqual(new Set([
        client.id, `game:${initialization.assignment.gameId}:public`,
        `game:${initialization.assignment.gameId}:player:${initialization.assignment.playerId}`,
      ]))
    }
    expect(server.sockets.adapter.rooms.has(`lobby:${lobby.lobbyId}`)).toBe(false)
    expect(await owner.emitWithAck('lobby.list', {})).toMatchObject({
      outcome: 'LOBBIES_FOUND', lobbies: [], maps: expect.any(Array), robots: expect.any(Array),
    })
    expect(await owner.emitWithAck('lobby.start', {})).toEqual({ outcome: 'NOT_A_MEMBER' })
    const outsider = await connect('Outsider')
    expect(await outsider.emitWithAck('membership.get', {})).toEqual({ outcome: 'NO_MEMBERSHIP', user: { userId: 'Outsider', username: 'Outsider' } })
    expect(await outsider.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })).toEqual({ outcome: 'LOBBY_NOT_FOUND' })
    expect(await outsider.emitWithAck('program.submit', {
      cardIds: first.hand.slice(0, 5).map((card) => card.id) as [string, string, string, string, string],
    })).toEqual({ outcome: 'NOT_A_MEMBER' })
    expect(createGame).toHaveBeenCalledTimes(1)
  })
  it('offers a map added after the service started', async () => {
    const client = await connect('Latecomer')
    const added = '3f1d9c54-0f1e-4a5e-9f39-2b4c0d5e6a71'
    maps.add({
      id: added, name: 'Added Map', icon: `icon:${added}`, layout: EMPTY_MAP_LAYOUT, retiredAt: null,
    })

    const listed = await client.emitWithAck('lobby.list', {})
    if (listed.outcome !== 'LOBBIES_FOUND') throw new Error(listed.outcome)

    expect(listed.maps.map((map) => map.id)).toContain(added)
    const created = await client.emitWithAck('lobby.create', { mapId: added })
    if (created.outcome !== 'LOBBY_JOINED') throw new Error(created.outcome)
    expect(created.lobby.map.name).toBe('Added Map')
  })

  it('refuses to open a lobby on a retired map', async () => {
    const client = await connect('Latecomer')
    const retired = '9c2e7b10-5a4d-4e8f-9b61-77c3d2e4f5a8'
    maps.add({
      id: retired, name: 'Retired Map', icon: `icon:${retired}`, layout: EMPTY_MAP_LAYOUT,
      retiredAt: 1_700_000_000_000,
    })

    const listed = await client.emitWithAck('lobby.list', {})
    if (listed.outcome !== 'LOBBIES_FOUND') throw new Error(listed.outcome)
    expect(listed.maps.map((map) => map.id)).not.toContain(retired)

    expect(await client.emitWithAck('lobby.create', { mapId: retired })).toEqual({ outcome: 'INVALID_REQUEST' })
  })

  it('creates the game on the map selected when its lobby was created', async () => {
    const owner = await connect('Map Owner')
    const lobby = await create(owner, EMPTY_MAP_ID)
    expect(lobby.map).toEqual({
      id: EMPTY_MAP_ID, name: BOARD_LAYOUTS[EMPTY_MAP_ID].name, icon: `icon:${EMPTY_MAP_ID}`,
    })

    const ready = started(owner)
    expect((await owner.emitWithAck('lobby.start', {})).outcome).toBe('STARTED')
    const initialization = await ready
    expect(createGame).toHaveBeenCalledWith(expect.objectContaining({ width: 21, height: 15 }), expect.any(String))
    expect(initialization.state.board.width).toBe(21)
    expect(initialization.state.board.height).toBe(15)
  })
  it.each(['missing', 'disconnected'] as const)('keeps the lobby retryable when a member is %s before start', async (state) => {
    const owner = await connect('Owner')
    const lobby = await create(owner)
    const other = await connect('Other')
    await other.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })
    const connection = server.sockets.sockets.get(other.id!)!
    if (state === 'missing') server.sockets.sockets.delete(other.id!)
    else connection.connected = false
    try {
      expect(await owner.emitWithAck('lobby.start', {}))
        .toEqual({ outcome: 'LOBBY_MEMBER_DISCONNECTED' })
      expect(createGame).not.toHaveBeenCalled()
      expect(await owner.emitWithAck('membership.get', {}))
        .toMatchObject({ outcome: 'IN_LOBBY', lobby: { lobbyId: lobby.lobbyId, playerCount: 2 } })
      expect([...server.sockets.adapter.rooms.keys()].some((room) => room.startsWith('game:'))).toBe(false)
    } finally {
      server.sockets.sockets.set(other.id!, connection)
      connection.connected = true
    }
    const ready = started(owner)
    expect((await owner.emitWithAck('lobby.start', {})).outcome).toBe('STARTED')
    expect((await ready).state.players).toHaveLength(2)
  })

  it('transfers ownership in join order and removes the last waiting member after the reconnect grace period', async () => {
    const owner = await connect('Owner')
    const lobby = await create(owner)
    const other = await connect('Other')
    await other.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })
    const updated = new Promise<LobbyState>((resolve) => other.once('lobby.updated', ({ lobby: state }) => resolve(state)))
    expect(await owner.emitWithAck('lobby.leave', {})).toEqual({ outcome: 'LEFT' })
    expect((await updated).ownerUserId).toBe('Other')
    await disconnectUntilExpiry(other, async () => {
      expect(await owner.emitWithAck('lobby.list', {})).toMatchObject({
        lobbies: [{ lobbyId: lobby.lobbyId, playerCount: 1 }],
      })
    })
    expect(await owner.emitWithAck('lobby.list', {})).toMatchObject({
      outcome: 'LOBBIES_FOUND', lobbies: [], maps: expect.any(Array), robots: expect.any(Array),
    })
    expect(server.sockets.adapter.rooms.has(`lobby:${lobby.lobbyId}`)).toBe(false)
  })
  it('treats leaving with no membership as already left', async () => {
    const stranger = await connect('Stranger')
    expect(await stranger.emitWithAck('lobby.leave', {})).toEqual({ outcome: 'LEFT' })
  })
  it('keeps the lobby usable if game preparation fails', async () => {
    const owner = await connect('Owner')
    const lobby = await create(owner)
    const events = vi.fn()
    owner.on('game.started', events)
    createGame.mockImplementationOnce(() => { throw new Error('Cannot construct game') })
    expect(await owner.emitWithAck('lobby.start', {})).toEqual({ outcome: 'INTERNAL_ERROR' })
    expect(server.sockets.sockets.get(owner.id!)!.rooms).toEqual(new Set([owner.id, `lobby:${lobby.lobbyId}`]))
    expect(events).not.toHaveBeenCalled()
    const ready = started(owner)
    expect((await owner.emitWithAck('lobby.start', {})).outcome).toBe('STARTED')
    await ready
  })
  it('isolates games and revokes room access on explicit game leave', async () => {
    const owners = [await connect('First'), await connect('Second')]
    const initializations: GameInitialization[] = []
    for (const owner of owners) {
      await create(owner)
      const ready = started(owner)
      await owner.emitWithAck('lobby.start', {})
      initializations.push(await ready)
    }
    expect(initializations[0].assignment.gameId).not.toBe(initializations[1].assignment.gameId)
    const foreignEvents = vi.fn()
    owners[1].onAny(foreignEvents)
    expect(await owners[0].emitWithAck('game.leave', {})).toEqual({ outcome: 'LEFT' })
    await owners[1].emitWithAck('membership.get', {})
    expect(foreignEvents).not.toHaveBeenCalled()
    expect(server.sockets.sockets.get(owners[0].id!)!.rooms).toEqual(new Set([owners[0].id]))
    expect((await create(owners[0])).name).toMatch(/^Lobby /)
  })
  it('discovers a committed start when its notification or acknowledgement was missed', async () => {
    const owner = await connect('Owner')
    const ownerUser = { userId: 'Owner', username: 'Owner' }
    expect(await owner.emitWithAck('membership.get', {})).toEqual({ outcome: 'NO_MEMBERSHIP', user: ownerUser })
    const lobby = await create(owner)
    expect(await owner.emitWithAck('membership.get', {})).toEqual({ outcome: 'IN_LOBBY', lobby, user: ownerUser })
    // Deliberately do not install a game.started listener or await its start ack.
    owner.emit('lobby.start', {}, () => {})
    const session = await owner.emitWithAck('membership.get', {})
    expect(session.outcome).toBe('IN_GAME')
    if (session.outcome !== 'IN_GAME') throw new Error(session.outcome)
    expect(session.initialization.hand).toHaveLength(9)
    expect(createGame).toHaveBeenCalledTimes(1)
    const duplicate = await connect('Owner')
    expect(await duplicate.emitWithAck('membership.get', {})).toEqual({ outcome: 'ALREADY_HAS_MEMBERSHIP' })
    await disconnect(owner)
    const restored = await duplicate.emitWithAck('membership.get', {})
    expect(restored.outcome).toBe('IN_GAME')
    if (restored.outcome !== 'IN_GAME') throw new Error(restored.outcome)
    expect(restored.initialization.assignment).toEqual(session.initialization.assignment)
    expect(restored.initialization.state.robots).toEqual(session.initialization.state.robots)
    expect(restored.initialization.hand).toEqual(session.initialization.hand)
    expect(restored.initialization.state.paused).toBe(false)
  })
  it('removes a disconnected waiting member before start and preserves a disconnected game member after it', async () => {
    const owner = await connect('Owner')
    const lobby = await create(owner)
    const other = await connect('Other')
    await other.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })
    await disconnectUntilExpiry(other, async () => {
      expect(await owner.emitWithAck('lobby.start', {})).toEqual({ outcome: 'LOBBY_MEMBER_DISCONNECTED' })
    })
    const ready = started(owner)
    await owner.emitWithAck('lobby.start', {})
    expect((await ready).state.players).toHaveLength(1)
    const replacement = await connect('Other')
    expect(await replacement.emitWithAck('membership.get', {})).toEqual({ outcome: 'NO_MEMBERSHIP', user: { userId: 'Other', username: 'Other' } })
    await disconnect(owner)
    const returnedOwner = await connect('Owner')
    const result = await returnedOwner.emitWithAck('membership.get', {})
    expect(result.outcome).toBe('IN_GAME')
  })
  it('rejects stale socket recovery and restores the waiting owner on a fresh connection', async () => {
    const owner = await connect('Owner')
    const lobby = await create(owner)
    const other = await connect('Other')
    const offset = new Promise((resolve) => owner.once('lobby.updated', resolve))
    await other.emitWithAck('lobby.join', { lobbyId: lobby.lobbyId })
    await offset
    const closed = new Promise((resolve) => server.sockets.sockets.get(owner.id!)!.once('disconnect', resolve))
    owner.io.engine.close()
    await closed
    const rejected = new Promise<Error>((resolve) => owner.once('connect_error', resolve))
    owner.connect()
    expect((await rejected).message).toBe('SOCKET_SESSION_EXPIRED')
    const replacement = await connect('Owner')
    for (const client of [replacement, other]) {
      expect(await client.emitWithAck('membership.get', {})).toMatchObject({
        outcome: 'IN_LOBBY', lobby: { lobbyId: lobby.lobbyId, ownerUserId: 'Owner', playerCount: 2 },
      })
    }
  })
  it('returns an internal error without retaining a failed lobby creation', async () => {
    const owner = await connect('Owner')
    const connection = server.sockets.sockets.get(owner.id!)!
    vi.spyOn(connection, 'join').mockImplementationOnce(() => { throw new Error('Room failure') })
    expect(await owner.emitWithAck('lobby.create', { mapId: TEST_MAP_ID })).toEqual({ outcome: 'INTERNAL_ERROR' })
    expect(await owner.emitWithAck('membership.get', {})).toEqual({ outcome: 'NO_MEMBERSHIP', user: { userId: 'Owner', username: 'Owner' } })
    expect(await owner.emitWithAck('lobby.list', {})).toMatchObject({
      outcome: 'LOBBIES_FOUND', lobbies: [], maps: expect.any(Array), robots: expect.any(Array),
    })
    expect(connection.rooms).toEqual(new Set([owner.id]))
    expect((await create(owner)).playerCount).toBe(1)
  })

  it('keeps a lobby available for retry after game creation fails', async () => {
    const owner = await connect('Owner')
    const lobby = await create(owner)
    createGame.mockImplementationOnce(() => { throw new Error('Factory failure') })
    expect(await owner.emitWithAck('lobby.start', {})).toEqual({ outcome: 'INTERNAL_ERROR' })
    expect(await owner.emitWithAck('membership.get', {})).toEqual({ outcome: 'IN_LOBBY', lobby, user: { userId: 'Owner', username: 'Owner' } })
    const ready = started(owner)
    expect((await owner.emitWithAck('lobby.start', {})).outcome).toBe('STARTED')
    await ready
  })

  it('restores membership and rooms when reattaching a game fails partway through', async () => {
    const owner = await connect('Owner')
    await create(owner)
    const ready = started(owner)
    await owner.emitWithAck('lobby.start', {})
    const initialization = await ready
    await disconnect(owner)
    const returned = await connect('Owner')
    const connection = server.sockets.sockets.get(returned.id!)!
    const join = connection.join.bind(connection)
    vi.spyOn(connection, 'join').mockImplementationOnce((rooms) => {
      void join(Array.isArray(rooms) ? rooms[0] : rooms)
      throw new Error('Room failure')
    })
    expect(await returned.emitWithAck('membership.get', {})).toEqual({ outcome: 'INTERNAL_ERROR' })
    expect(connection.rooms).toEqual(new Set([returned.id]))
    const restored = await returned.emitWithAck('membership.get', {})
    expect(restored).toMatchObject({
      outcome: 'IN_GAME', initialization: { assignment: initialization.assignment, state: { paused: false } },
    })
  })

})
