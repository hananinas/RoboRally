import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type {
  Card, ClientToServerEvents, GameInitialization, Instruction, PlayerState, ProgramCardIds, ServerToClientEvents,
  UpgradeChange, UpgradeShopChanged, UpgradeStarted,
} from '@robo-rally/game-events'
import { io as createClient, type Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { UpgradeCard, type Game } from '@/domain/game/index'
import type { SocketGateway } from '@/transport/socketio/socketGateway'
import * as gameSessionModule from '@/application/game/GameSession'
import { createSessionStore, type SessionStore } from '@/application/auth/sessionStore'
import { authCookieHeader } from './authTestHelper.ts'
import { withAddableMaps } from './mapCatalogTestHelper.ts'
import { startTestSocketServer } from './gameServerTestHelper.ts'
import { EMPTY_MAP_LAYOUT } from './fixtures/boardLayouts.ts'

type Client = Socket<ServerToClientEvents, ClientToServerEvents>
type GameStarted = Parameters<ServerToClientEvents['game.started']>[0]

const UPGRADE_MAP_ID = '7f4a1d52-0c1e-4a26-9a53-6a3a2b9c1d10'
// The empty map with its checkpoints moved into the far corners: a single test round
// always ends in the upgrade phase instead of winning the game.
const UPGRADE_MAP_LAYOUT = { ...EMPTY_MAP_LAYOUT, checkpoints: [[20, 14], [0, 14]] as const }

// How far a card moves the robot, so a program can be built from the calmest cards in hand.
// Routines come last: they would ask the player for a decision and stall the round.
const DISPLACEMENT: Partial<Record<Instruction, number>> = {
  TURN_LEFT: 0, TURN_RIGHT: 0, U_TURN: 0, POWER_UP: 0,
  MOVE_1: 1, BACK_UP: 1, MOVE_2: 2, MOVE_3: 3, AGAIN: 4, REPEAT_ROUTINE: 4,
}

function calmestProgram(hand: readonly Card[]): ProgramCardIds {
  const [first, second, third, fourth, fifth] = [...hand]
    .sort((a, b) => (DISPLACEMENT[a.instruction] ?? 9) - (DISPLACEMENT[b.instruction] ?? 9))
    .map(({ id }) => id)
  return [first, second, third, fourth, fifth]
}

// Real Socket.IO connections exercise validation, acknowledgements and the public broadcast.
describe('Upgrades over Socket.IO', () => {
  let server: SocketGateway
  let url: string
  let clients: Client[]
  let sessions: MockInstance<typeof gameSessionModule.GameSession>
  let sessionStore: SessionStore

  beforeEach(async () => {
    clients = []
    sessions = vi.spyOn(gameSessionModule, 'GameSession')
    const http = createServer()
    sessionStore = createSessionStore({ oidcClient: { refreshToken: vi.fn() }, refreshBufferSeconds: 0 })
    const maps = withAddableMaps()
    maps.add({
      id: UPGRADE_MAP_ID, name: 'Upgrade test map', icon: `icon:${UPGRADE_MAP_ID}`, layout: UPGRADE_MAP_LAYOUT,
      retiredAt: null, difficulty: 'Ungraded', gameLength: 'Ungraded',
    })
    maps.catalog.refresh()
    const listening = await startTestSocketServer({ httpServer: http, sessionStore, mapCatalog: maps.catalog })
    server = listening.server
    url = listening.url
  })

  afterEach(async () => {
    vi.useRealTimers()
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
    const created = await members[0].timeout(1000).emitWithAck('lobby.create', { mapId: UPGRADE_MAP_ID })
    if (created.outcome !== 'LOBBY_JOINED') throw new Error(created.outcome)
    for (const member of members.slice(1)) {
      await member.timeout(1000).emitWithAck('lobby.join', { lobbyId: created.lobby.lobbyId })
    }
    const started = members.map((member) => new Promise<GameStarted>((resolve) => member.once('game.started', resolve)))
    expect((await members[0].timeout(1000).emitWithAck('lobby.start', {})).outcome).toBe('STARTED')
    const joined = (await Promise.all(started)).map((payload) => payload.initialization)
    return { game: sessions.mock.results[0].value.game as Game, joined }
  }

  // Plays one round over the socket, which ends in the upgrade phase with the shop open.
  async function enterUpgradePhase(
    members: Client[], joined: readonly GameInitialization[],
  ): Promise<{ started: UpgradeStarted; shop: UpgradeShopChanged['shop'] }> {
    // Every member awaits both broadcasts, so no opening event is left in flight for a later listener.
    const announced = Promise.all(members.map((member) => Promise.all([
      new Promise<UpgradeStarted>((resolve) => member.once('upgrade.started', resolve)),
      new Promise<UpgradeShopChanged>((resolve) => member.once('upgrade.shopChanged', resolve)),
    ])))
    for (const [index, member] of members.entries()) {
      expect((await member.timeout(1000).emitWithAck('program.submit', { cardIds: calmestProgram(joined[index].hand) })).outcome)
        .toBe('ACCEPTED')
    }
    const [[started, changed]] = await announced
    return { started, shop: changed.shop }
  }

  it('uses a Recharge, acknowledges it, and tells every player the new energy', async () => {
    const first = await connect('First')
    const second = await connect('Second')
    const { game, joined: [a] } = await start([first, second])
    const card = new UpgradeCard(randomUUID(), 'RECHARGE')
    game.players.find(({ id }) => id === a.assignment.playerId)!.buyUpgrade(card)._unsafeUnwrap()
    const seen = [first, second].map((client) => new Promise<UpgradeChange>((resolve) => client.once('upgrade.used', resolve)))

    expect(await first.timeout(1000).emitWithAck('upgrade.use', { cardId: card.id })).toEqual({ outcome: 'ACCEPTED' })

    const expected: UpgradeChange = {
      gameId: game.id,
      playerId: a.assignment.playerId,
      card: { cardId: card.id, upgrade: 'RECHARGE', kind: 'TEMPORARY', cost: 0 },
      energy: 8,
    }
    expect(await Promise.all(seen)).toEqual([expected, expected])
    const snapshot = await second.timeout(1000).emitWithAck('membership.get', {})
    if (snapshot.outcome !== 'IN_GAME') throw new Error(snapshot.outcome)
    expect(snapshot.initialization.state.players.find((player: PlayerState) => player.playerId === a.assignment.playerId))
      .toMatchObject({ energy: 8, upgrades: [] })
  })

  it("shows each player's upgrades in the game state", async () => {
    const first = await connect('First')
    const second = await connect('Second')
    const { game, joined: [a] } = await start([first, second])
    const card = new UpgradeCard(randomUUID(), 'HOVER_UNIT')
    game.players.find(({ id }) => id === a.assignment.playerId)!.buyUpgrade(card)._unsafeUnwrap()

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

  it('opens the shop for every player when the upgrade phase starts', async () => {
    const first = await connect('First')
    const second = await connect('Second')
    const { game, joined } = await start([first, second])
    const opening = new Promise<UpgradeShopChanged>((resolve) => second.once('upgrade.shopChanged', resolve))

    const { started, shop } = await enterUpgradePhase([first, second], joined)

    expect(started).toEqual({ gameId: game.id })
    expect(shop.cards).toHaveLength(2)
    expect(joined.map(({ assignment }) => assignment.playerId)).toContain(shop.buyerId)
    expect((await opening).shop).toEqual(shop)
  })

  it('lets the player whose turn it is buy, and tells everyone about the purchase and the shop', async () => {
    const first = await connect('First')
    const second = await connect('Second')
    const { game, joined } = await start([first, second])
    const shop = (await enterUpgradePhase([first, second], joined)).shop
    const buyerIndex = joined.findIndex(({ assignment }) => assignment.playerId === shop.buyerId)
    const [buyer, other] = buyerIndex === 0 ? [first, second] : [second, first]
    const energyBeforePurchase = game.players.find(({ id }) => id === shop.buyerId)!.energy
    const card = shop.cards[0]
    const bought = [first, second].map((client) => new Promise<UpgradeChange>((resolve) => client.once('upgrade.bought', resolve)))
    const changed = [first, second].map((client) => new Promise<UpgradeShopChanged>((resolve) => client.once('upgrade.shopChanged', resolve)))

    expect(await other.timeout(1000).emitWithAck('upgrade.buy', { cardId: card.cardId })).toEqual({ outcome: 'NOT_YOUR_TURN' })
    expect(await buyer.timeout(1000).emitWithAck('upgrade.buy', { cardId: card.cardId })).toEqual({ outcome: 'ACCEPTED' })

    for (const event of await Promise.all(bought)) {
      expect(event).toEqual({ gameId: game.id, playerId: shop.buyerId, card, energy: energyBeforePurchase - card.cost })
    }
    const otherPlayerId = joined[1 - buyerIndex].assignment.playerId
    for (const event of await Promise.all(changed)) {
      expect(event.shop.buyerId).toBe(otherPlayerId)
      expect(event.shop.cards.map(({ cardId }) => cardId)).toEqual(shop.cards.slice(1).map(({ cardId }) => cardId))
    }
    const snapshot = await other.timeout(1000).emitWithAck('membership.get', {})
    if (snapshot.outcome !== 'IN_GAME') throw new Error(snapshot.outcome)
    expect(snapshot.initialization.state.upgradeShop).toMatchObject({ buyerId: otherPlayerId })
    expect(snapshot.initialization.state.players.find((player: PlayerState) => player.playerId === shop.buyerId)?.upgrades)
      .toEqual([card])
  })

  it('rejects buying while the shop is closed', async () => {
    const first = await connect('First')
    const second = await connect('Second')
    const { joined } = await start([first, second])
    expect(joined[0].state.upgradeShop).toBeNull()

    expect(await first.timeout(1000).emitWithAck('upgrade.buy', { cardId: randomUUID() })).toEqual({ outcome: 'WRONG_PHASE' })
  })

  it('hands the shop turn on when the buyer presses Done', async () => {
    const first = await connect('First')
    const second = await connect('Second')
    const { joined } = await start([first, second])
    const { shop } = await enterUpgradePhase([first, second], joined)
    const [buyer, other] = joined[0].assignment.playerId === shop.buyerId ? [first, second] : [second, first]
    const otherPlayerId = joined.find(({ assignment }) => assignment.playerId !== shop.buyerId)!.assignment.playerId
    const changed = new Promise<UpgradeShopChanged>((resolve) => other.once('upgrade.shopChanged', resolve))

    expect(await buyer.timeout(1000).emitWithAck('upgrade.done', {})).toEqual({ outcome: 'ACCEPTED' })

    expect((await changed).shop).toEqual({ cards: shop.cards, buyerId: otherPlayerId })
  })

  async function startTimedShop(names = ['A', 'B']) {
    const members = await Promise.all(names.map(connect))
    const { game, joined } = await start(members)
    const { shop } = await enterUpgradePhase(members, joined)
    const session = sessions.mock.results[0].value as gameSessionModule.GameSession
    expect(session.timerState()).toEqual({ status: 'IDLE' })
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    session.markUpgradeDone(shop.buyerId!)._unsafeUnwrap()()
    const deadline = Date.now() + 30_000
    expect(session.timerState()).toEqual({ status: 'RUNNING', deadline })
    return { session, game, deadline, buyer: game.upgradeShopState!.buyerId!, cardId: shop.cards[0].cardId }
  }

  it('keeps the first Done deadline and any purchases when time runs out', async () => {
    const { session, game, deadline, buyer, cardId } = await startTimedShop(['A', 'B', 'C'])
    vi.advanceTimersByTime(10_000)
    session.buyUpgrade(buyer, cardId)._unsafeUnwrap()()
    session.markUpgradeDone(buyer)._unsafeUnwrap()()
    expect(session.timerState()).toEqual({ status: 'RUNNING', deadline })

    vi.advanceTimersByTime(20_000)
    expect(game.lastActivePhase).toBe('programming')
    expect(game.players.find(player => player.id === buyer)!.upgrades[0].id).toBe(cardId)
    expect(session.timerState()).toEqual({ status: 'IDLE' })
  })

  it('rejects a purchase at the deadline even before the timeout callback runs', async () => {
    const { session, game, deadline, buyer, cardId } = await startTimedShop()
    vi.setSystemTime(deadline)
    expect(session.buyUpgrade(buyer, cardId)._unsafeUnwrapErr()).toBe('WRONG_PHASE')
    expect(game.lastActivePhase).toBe('programming')
  })

  it('clears the deadline when everyone finishes early', async () => {
    const { session, game, buyer } = await startTimedShop()
    session.markUpgradeDone(buyer)._unsafeUnwrap()()
    vi.advanceTimersByTime(30_000)
    expect(game.lastActivePhase).toBe('programming')
    expect(session.timerState()).toEqual({ status: 'IDLE' })
  })

  it('passes at the deadline while paused but waits for resume to deal', async () => {
    const { game, buyer } = await startTimedShop()
    game.pause()._unsafeUnwrap()
    vi.advanceTimersByTime(30_000)
    expect(game.hasMarkedUpgradeDone(buyer)).toBe(true)
    expect(game.upgradeShopState?.buyerId).toBeNull()
    expect(game.resume()._unsafeUnwrap().programmingStarted).toBe(true)
  })

  it('rejects a player who is not in a game', async () => {
    const loner = await connect('Loner')

    expect(await loner.timeout(1000).emitWithAck('upgrade.use', { cardId: randomUUID() }))
      .toEqual({ outcome: 'NOT_A_MEMBER' })
  })
})
