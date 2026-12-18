import { UpgradeShop } from '@/domain/game/UpgradeShop'
import { err, ok } from 'neverthrow'
import type {
  AssemblyClosed, AssemblyUpdated, AssemblyView,
  ClientToServerEvents, GameInitialization, ServerToClientEvents,
} from '@robo-rally/game-events'
import { io, type Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionStore } from '@/application/auth/sessionStore'
import { DECK_INSTRUCTIONS, HAND_SIZE } from '@/domain/game/index'
import type { StoredGame, StoredSeat } from '@/infra/GameRepository'
import type { SocketGateway } from '@/transport/socketio/socketGateway'
import { authCookieHeader } from './authTestHelper.ts'
import { TEST_MAP_ID } from './fixtures/boardLayouts.ts'
import { startTestSocketServer } from './gameServerTestHelper.ts'
import { createFakeGameRepository } from './repositoryTestHelper.ts'

type Client = Socket<ServerToClientEvents, ClientToServerEvents>

const GAME_ID = '3f1b4c2e-5d6a-4b8c-9e0f-1a2b3c4d5e6f'

function storedSeat(userId: string, lastCheckpoint: number, x: number): StoredSeat {
  return {
    userId,
    username: userId,
    colorHex: '#e55f5f',
    robotDesignId: 'tank',
    player: {
      playerId: `player-${userId}`,
      position: { x, y: 2 },
      orientation: 'NORTH',
      lastCheckpoint,
      upgrades: [],
      energy: 5,
      hand: DECK_INSTRUCTIONS.slice(0, HAND_SIZE)
        .map((instruction, index) => ({ id: `${userId}-hand-${index}`, instruction })),
      deck: {
        drawPile: DECK_INSTRUCTIONS.slice(HAND_SIZE)
          .map((instruction, index) => ({ id: `${userId}-draw-${index}`, instruction })),
        discardPile: [],
      },
    },
  }
}

function storedGame(overrides: Partial<StoredGame> = {}): StoredGame {
  return {
    id: GAME_ID,
    name: 'Friday night',
    mapId: TEST_MAP_ID,
    completedRounds: 4,
    seats: [storedSeat('red', 2, 1), storedSeat('blue', 1, 3)],
    upgradeShop: UpgradeShop.withFullDeck().snapshot,
    energyCubes: [],
    ...overrides,
  }
}

describe('reopening a game over Socket.IO', () => {
  let server: SocketGateway
  let sessionStore: SessionStore
  let url: string
  let clients: Client[]
  let gameRepository: ReturnType<typeof createFakeGameRepository>

  beforeEach(async () => {
    clients = []
    gameRepository = createFakeGameRepository()
    gameRepository.requireSeat.mockReturnValue(ok(undefined))
    gameRepository.loadGame.mockReturnValue(ok(storedGame()))
    ;({ server, sessionStore, url } = await startTestSocketServer({ gameRepository }))
  })

  afterEach(async () => {
    for (const client of clients) client.disconnect()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    vi.restoreAllMocks()
  })

  async function connect(userId: string): Promise<Client> {
    const client: Client = io(url, {
      autoConnect: false, transports: ['websocket'], reconnection: false, ackTimeout: 1000,
      extraHeaders: authCookieHeader(sessionStore, userId, userId),
    })
    clients.push(client)
    const connected = new Promise<void>((resolve) => client.once('connect', resolve))
    client.connect()
    await connected
    return client
  }

  async function reopen(client: Client): Promise<AssemblyView> {
    const result = await client.emitWithAck('game.reopen', { gameId: GAME_ID })
    if (result.outcome !== 'ASSEMBLING') throw new Error(result.outcome)
    return result.assembly
  }

  async function outcomeOf(client: Client): Promise<string> {
    return (await client.emitWithAck('game.reopen', { gameId: GAME_ID })).outcome
  }

  it('answers the stored roster with only the sender connected', async () => {
    const assembly = await reopen(await connect('red'))

    expect(assembly).toMatchObject({
      gameId: GAME_ID,
      name: 'Friday night',
      mapId: TEST_MAP_ID,
      roundCount: 4,
      ownerUserId: 'red',
    })
    expect(assembly.seats).toEqual([
      expect.objectContaining({ userId: 'red', lastCheckpoint: 2, presence: 'CONNECTED' }),
      expect.objectContaining({ userId: 'blue', lastCheckpoint: 1, presence: 'ABSENT' }),
    ])
  })

  it('puts a second member into the assembly the first one opened', async () => {
    const red = await connect('red')
    const first = await reopen(red)
    const updated = new Promise<AssemblyView>((resolve) =>
      red.once('game.assemblyUpdated', ({ assembly }) => resolve(assembly)))

    const second = await reopen(await connect('blue'))

    expect(second.gameId).toBe(first.gameId)
    expect(second.ownerUserId).toBe('red')
    expect(second.seats.every((seat) => seat.presence === 'CONNECTED')).toBe(true)
    expect((await updated).seats.every((seat) => seat.presence === 'CONNECTED')).toBe(true)
  })

  it('tells the seat-holders who are not in the assembly how many are waiting', async () => {
    const blue = await connect('blue')
    const updated = new Promise<AssemblyUpdated>((resolve) => blue.once('game.assemblyUpdated', resolve))
    const red = await connect('red')

    await reopen(red)

    const { assembly } = await updated
    expect(assembly.gameId).toBe(GAME_ID)
    expect(assembly.seats.filter((seat) => seat.presence === 'CONNECTED').map((seat) => seat.userId))
      .toEqual(['red'])
  })

  it('tells the other seat-holders when the assembly closes', async () => {
    const blue = await connect('blue')
    const closed = new Promise<AssemblyClosed>((resolve) => blue.once('game.assemblyClosed', resolve))
    const red = await connect('red')
    await reopen(red)

    expect((await red.emitWithAck('game.detach', {})).outcome).toBe('DETACHED')

    expect(await closed).toEqual({ gameId: GAME_ID })
  })

  it('tells a reconnecting member they are in an assembly', async () => {
    const red = await connect('red')
    await reopen(red)

    const membership = await red.emitWithAck('membership.get', {})

    expect(membership.outcome).toBe('IN_ASSEMBLY')
  })

  it('reports an unknown game ahead of a seat the sender never held', async () => {
    gameRepository.loadGame.mockReturnValue(err('GAME_NOT_FOUND'))
    gameRepository.requireSeat.mockReturnValue(err('NOT_A_MEMBER'))

    expect(await outcomeOf(await connect('green'))).toBe('GAME_NOT_FOUND')
  })

  it('refuses a game whose map the catalog no longer holds', async () => {
    gameRepository.loadGame.mockReturnValue(ok(storedGame({ mapId: 'no-such-map' })))

    expect(await outcomeOf(await connect('red'))).toBe('BOARD_UNAVAILABLE')
  })

  it('starts the game for every connected member', async () => {
    const red = await connect('red')
    const blue = await connect('blue')
    await reopen(red)
    await reopen(blue)
    const startedForBlue = new Promise<GameInitialization>((resolve) =>
      blue.once('game.started', ({ initialization }) => resolve(initialization)))

    expect((await red.emitWithAck('game.start', {})).outcome).toBe('STARTED')

    const initialization = await startedForBlue
    if (initialization.outcome !== 'JOINED') throw new Error(initialization.outcome)
    expect(initialization.assignment.gameId).toBe(GAME_ID)
    expect(initialization.assignment.playerId).toBe('player-blue')
    expect(initialization.state.robots.map((robot) => robot.playerId)).toEqual(['player-red', 'player-blue'])
    expect(gameRepository.markPlayerLeft).not.toHaveBeenCalled()
  })

  it('resumes each player with their saved energy and upgrades', async () => {
    const red = storedSeat('red', 2, 1)
    gameRepository.loadGame.mockReturnValue(ok(storedGame({
      seats: [{ ...red, player: { ...red.player, energy: 8, upgrades: [{ id: 'hover', upgrade: 'HOVER_UNIT' }] } }, storedSeat('blue', 1, 3)],
    })))
    const redClient = await connect('red')
    const blueClient = await connect('blue')
    await reopen(redClient)
    await reopen(blueClient)
    const startedForBlue = new Promise<GameInitialization>((resolve) =>
      blueClient.once('game.started', ({ initialization }) => resolve(initialization)))

    expect((await redClient.emitWithAck('game.start', {})).outcome).toBe('STARTED')

    const initialization = await startedForBlue
    if (initialization.outcome !== 'JOINED') throw new Error(initialization.outcome)
    expect(initialization.state.players.find(({ playerId }) => playerId === 'player-red')?.upgrades)
      .toEqual([{ cardId: 'hover', upgrade: 'HOVER_UNIT', kind: 'PERMANENT', cost: 1 }])
    expect(initialization.state.players.map(({ playerId, energy }) => [playerId, energy]))
      .toEqual(expect.arrayContaining([['player-red', 8], ['player-blue', 5]]))
  })

  it('keeps every seat if attendance changes before the host starts', async () => {
    const red = await connect('red')
    const blue = await connect('blue')
    await reopen(red)
    await reopen(blue)
    expect((await red.emitWithAck('game.start', { absentUserIds: ['blue'] })).outcome).toBe('ROSTER_CHANGED')
    await blue.emitWithAck('game.detach', {})
    expect((await red.emitWithAck('game.start', {})).outcome).toBe('ROSTER_CHANGED')
    expect((await red.emitWithAck('game.start', { absentUserIds: ['green'] })).outcome).toBe('ROSTER_CHANGED')
    expect(gameRepository.markPlayerLeft).not.toHaveBeenCalled()
    await reopen(blue)
    expect((await red.emitWithAck('game.start', { absentUserIds: [] })).outcome).toBe('STARTED')
  })

  it('leaves behind a member who is not connected when the owner starts', async () => {
    const red = await connect('red')
    await reopen(red)
    const startedForRed = new Promise<GameInitialization>((resolve) =>
      red.once('game.started', ({ initialization }) => resolve(initialization)))

    expect((await red.emitWithAck('game.start', { absentUserIds: ['blue'] })).outcome).toBe('STARTED')

    const initialization = await startedForRed
    if (initialization.outcome !== 'JOINED') throw new Error(initialization.outcome)
    expect(initialization.state.robots.map((robot) => robot.playerId)).toEqual(['player-red'])
    expect(gameRepository.markPlayerLeft).toHaveBeenCalledWith(GAME_ID, 'player-blue')
  })

  it('refuses a start from a member who does not own the assembly', async () => {
    await reopen(await connect('red'))
    const blue = await connect('blue')
    await reopen(blue)

    expect((await blue.emitWithAck('game.start', {})).outcome).toBe('NOT_OWNER')
  })

  it('refuses a start from someone in no assembly', async () => {
    const green = await connect('green')

    expect((await green.emitWithAck('game.start', {})).outcome).toBe('NOT_A_MEMBER')
  })

  it('keeps the seat when a member backs out, and hands ownership on', async () => {
    const red = await connect('red')
    const blue = await connect('blue')
    await reopen(red)
    await reopen(blue)
    const updated = new Promise<AssemblyView>((resolve) =>
      blue.once('game.assemblyUpdated', ({ assembly }) => resolve(assembly)))

    expect((await red.emitWithAck('game.detach', {})).outcome).toBe('DETACHED')

    const assembly = await updated
    expect(assembly.ownerUserId).toBe('blue')
    expect(assembly.seats.map((seat) => [seat.userId, seat.presence])).toEqual([['red', 'ABSENT'], ['blue', 'CONNECTED']])
    expect(gameRepository.markPlayerLeft).not.toHaveBeenCalled()
  })

  it('puts the game down when the last member backs out', async () => {
    const red = await connect('red')
    await reopen(red)

    expect((await red.emitWithAck('game.detach', {})).outcome).toBe('DETACHED')

    expect((await red.emitWithAck('membership.get', {})).outcome).toBe('NO_MEMBERSHIP')
    expect((await reopen(red)).ownerUserId).toBe('red')
  })

  it('keeps the assembly open for a member who is still on their way back', async () => {
    const red = await connect('red')
    const blue = await connect('blue')
    await reopen(red)
    await reopen(blue)
    const blueDropped = new Promise<AssemblyView>((resolve) =>
      red.once('game.assemblyUpdated', ({ assembly }) => resolve(assembly)))
    blue.disconnect()

    expect((await blueDropped).seats.map((seat) => seat.presence)).toEqual(['CONNECTED', 'RECONNECTING'])

    expect((await red.emitWithAck('game.detach', {})).outcome).toBe('DETACHED')
    const returning = await connect('blue')
    expect((await returning.emitWithAck('membership.get', {})).outcome).toBe('IN_ASSEMBLY')
  })

  it('refuses a start while a seat is being kept for someone coming back', async () => {
    const red = await connect('red')
    const blue = await connect('blue')
    await reopen(red)
    await reopen(blue)
    const blueDropped = new Promise<void>((resolve) => red.once('game.assemblyUpdated', () => resolve()))
    blue.disconnect()
    await blueDropped

    expect((await red.emitWithAck('game.start', {})).outcome).toBe('MEMBER_RECONNECTING')
  })

  it('refuses a back out from someone in no assembly', async () => {
    const green = await connect('green')

    expect((await green.emitWithAck('game.detach', {})).outcome).toBe('NOT_A_MEMBER')
  })

  it('refuses a user who is already in a lobby', async () => {
    const red = await connect('red')
    const created = await red.emitWithAck('lobby.create', { mapId: TEST_MAP_ID })
    expect(created.outcome).toBe('LOBBY_JOINED')

    expect(await outcomeOf(red)).toBe('ALREADY_HAS_MEMBERSHIP')
  })
})
