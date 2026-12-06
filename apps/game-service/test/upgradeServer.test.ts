import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { ClientToServerEvents, GameInitialization, PlayerState, ServerToClientEvents, UpgradeUsed } from '@robo-rally/game-events'
import { io as createClient, type Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { UpgradeCard, type Game } from '@/domain/game/index'
import { createGameSocketServer, type GameSocketServer } from '@/transport/socketio/gameServer.ts'
import * as gameSessionModule from '@/transport/socketio/gameSession/GameSession.ts'
import { createSessionStore, type SessionStore } from '@/auth/sessionStore'
import { authCookieHeader } from './authTestHelper.ts'
import { createFakeGameRepository } from './repositoryTestHelper.ts'
import { createFakeMapCatalog } from './mapCatalogTestHelper.ts'
import { TEST_MAP_ID } from './fixtures/boardLayouts.ts'

type Client = Socket<ServerToClientEvents, ClientToServerEvents>
type GameStarted = Parameters<ServerToClientEvents['game.started']>[0]

// Real Socket.IO connections exercise validation, acknowledgements and the public broadcast.
describe('upgrade.use over Socket.IO', () => {
  let server: GameSocketServer
  let url: string
  let clients: Client[]
  let sessions: MockInstance<typeof gameSessionModule.GameSession>
  let sessionStore: SessionStore

  beforeEach(async () => {
    clients = []
    sessions = vi.spyOn(gameSessionModule, 'GameSession')
    const http = createServer()
    sessionStore = createSessionStore({ oidcClient: { refreshToken: vi.fn() }, refreshBufferSeconds: 0 })
    server = createGameSocketServer(http, sessionStore, createFakeGameRepository(), createFakeMapCatalog())
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`
  })

  afterEach(async () => {
    for (const client of clients) client.disconnect()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    vi.restoreAllMocks()
  })

  async function connect(username: string): Promise<Client> {
    const client: Client = createClient(url, {
      transports: ['websocket'], autoConnect: false, reconnection: false,
      extraHeaders: authCookieHeader(sessionStore, username, username),
    })
    clients.push(client)
    await new Promise<void>((resolve, reject) => {
      client.once('connect', resolve)
      client.once('connect_error', reject)
      client.connect()
    })
    return client
  }

  async function start(members: Client[]): Promise<{ game: Game; joined: GameInitialization[] }> {
    const created = await members[0].timeout(1000).emitWithAck('lobby.create', { mapId: TEST_MAP_ID })
    if (created.outcome !== 'LOBBY_JOINED') throw new Error(created.outcome)
    for (const member of members.slice(1)) {
      await member.timeout(1000).emitWithAck('lobby.join', { lobbyId: created.lobby.lobbyId })
    }
    const started = members.map((member) => new Promise<GameStarted>((resolve) => member.once('game.started', resolve)))
    expect((await members[0].timeout(1000).emitWithAck('lobby.start', {})).outcome).toBe('STARTED')
    const joined = (await Promise.all(started)).map((payload) => payload.initialization)
    return { game: sessions.mock.results[0].value.game as Game, joined }
  }

  it('uses a Recharge, acknowledges it, and tells every player the new energy', async () => {
    const first = await connect('First')
    const second = await connect('Second')
    const { game, joined: [a] } = await start([first, second])
    const card = new UpgradeCard(randomUUID(), 'RECHARGE')
    game.players.find(({ id }) => id === a.assignment.playerId)!.addUpgrade(card)._unsafeUnwrap()
    const seen = [first, second].map((client) => new Promise<UpgradeUsed>((resolve) => client.once('upgrade.used', resolve)))

    expect(await first.timeout(1000).emitWithAck('upgrade.use', { cardId: card.id })).toEqual({ outcome: 'ACCEPTED' })

    const expected: UpgradeUsed = {
      gameId: game.id,
      playerId: a.assignment.playerId,
      card: { cardId: card.id, upgrade: 'RECHARGE', kind: 'TEMPORARY', cost: 0 },
      energy: 3,
    }
    expect(await Promise.all(seen)).toEqual([expected, expected])
    const snapshot = await second.timeout(1000).emitWithAck('membership.get', {})
    if (snapshot.outcome !== 'IN_GAME') throw new Error(snapshot.outcome)
    expect(snapshot.initialization.state.players.find((player: PlayerState) => player.playerId === a.assignment.playerId))
      .toMatchObject({ energy: 3, upgrades: [] })
  })

  it("shows each player's upgrades in the game state", async () => {
    const first = await connect('First')
    const second = await connect('Second')
    const { game, joined: [a] } = await start([first, second])
    const card = new UpgradeCard(randomUUID(), 'HOVER_UNIT')
    game.players.find(({ id }) => id === a.assignment.playerId)!.addUpgrade(card)._unsafeUnwrap()

    const snapshot = await second.timeout(1000).emitWithAck('membership.get', {})
    if (snapshot.outcome !== 'IN_GAME') throw new Error(snapshot.outcome)
    expect(snapshot.initialization.state.players.find((player: PlayerState) => player.playerId === a.assignment.playerId)?.upgrades)
      .toEqual([{ cardId: card.id, upgrade: 'HOVER_UNIT', kind: 'PERMANENT', cost: 1 }])
  })

  it('rejects a card the player does not hold and a malformed request', async () => {
    const first = await connect('First')
    const second = await connect('Second')
    await start([first, second])

    expect(await first.timeout(1000).emitWithAck('upgrade.use', { cardId: randomUUID() }))
      .toEqual({ outcome: 'UPGRADE_NOT_OWNED' })
    const emit = first.timeout(1000).emitWithAck.bind(first.timeout(1000)) as unknown as
      (event: string, payload: unknown) => Promise<unknown>
    expect(await emit('upgrade.use', { cardId: 'not-a-uuid' })).toEqual({ outcome: 'INVALID_REQUEST' })
  })

  it('rejects a player who is not in a game', async () => {
    const loner = await connect('Loner')

    expect(await loner.timeout(1000).emitWithAck('upgrade.use', { cardId: randomUUID() }))
      .toEqual({ outcome: 'NOT_A_MEMBER' })
  })
})
