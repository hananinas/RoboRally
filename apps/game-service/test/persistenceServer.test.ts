import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import type { ClientToServerEvents, ServerToClientEvents } from '@robo-rally/game-events'
import { io, type Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionStore } from '@/application/auth/sessionStore'
import { HAND_SIZE } from '@/domain/game/Deck'
import { DECK_INSTRUCTIONS } from '@/domain/game/deckComposition'
import { DATABASE_FILE_NAME, openDatabase } from '@/infra/database'
import { createGameRepository } from '@/infra/GameRepository'
import type { GameSocketServer } from '@/transport/socketio/gameServer'
import { authCookieHeader } from './authTestHelper.ts'
import { startTestSocketServer } from './gameServerTestHelper.ts'
import { TEST_MAP_ID } from './fixtures/boardLayouts.ts'

type Client = Socket<ServerToClientEvents, ClientToServerEvents>

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations', import.meta.url))

describe('a game played over Socket.IO', () => {
  let dataDir: string
  let database: DatabaseSync
  let server: GameSocketServer
  let sessionStore: SessionStore
  let url: string
  let clients: Client[]

  beforeEach(async () => {
    clients = []
    dataDir = mkdtempSync(resolve(tmpdir(), 'robo-rally-'))
    execFileSync('dbmate', [
      '--url', `sqlite:${resolve(dataDir, DATABASE_FILE_NAME)}`,
      '--migrations-dir', MIGRATIONS_DIR,
      '--no-dump-schema',
      'up',
    ], { stdio: 'pipe' })
    database = openDatabase(dataDir)
    ;({ server, sessionStore, url } = await startTestSocketServer({ gameRepository: createGameRepository(database) }))
  })

  afterEach(async () => {
    for (const client of clients) client.disconnect()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    database.close()
    rmSync(dataDir, { recursive: true, force: true })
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

  async function startGame(): Promise<{ owner: Client; guest: Client; gameId: string }> {
    const owner = await connect('Bence')
    const guest = await connect('Dane')
    const created = await owner.emitWithAck('lobby.create', { mapId: TEST_MAP_ID, name: 'Friday night' })
    if (created.outcome !== 'LOBBY_JOINED') throw new Error(created.outcome)
    const joined = await guest.emitWithAck('lobby.join', { lobbyId: created.lobby.lobbyId })
    if (joined.outcome !== 'LOBBY_JOINED') throw new Error(joined.outcome)
    const started = await owner.emitWithAck('lobby.start', {})
    if (started.outcome !== 'STARTED') throw new Error(started.outcome)
    return { owner, guest, gameId: started.gameId }
  }

  function gameRow() {
    return database.prepare('SELECT * FROM game').get()!
  }

  function seatRows() {
    return database.prepare('SELECT * FROM seat ORDER BY user_id').all()
  }

  function pileCounts(playerId: string) {
    return database.prepare(
      'SELECT pile, COUNT(*) AS total FROM card WHERE player_id = ? GROUP BY pile ORDER BY pile',
    ).all(playerId)
  }

  function standing(rows: readonly Record<string, unknown>[]) {
    return rows.map(({ player_id, position_x, position_y, orientation, last_checkpoint }) =>
      ({ player_id, position_x, position_y, orientation, last_checkpoint }))
  }

  async function leave(client: Client) {
    const result = await client.emitWithAck('game.leave', {})
    if (result.outcome !== 'LEFT') throw new Error(result.outcome)
  }

  it('is stored as in progress with a seat and a dealt deck for every player', async () => {
    const { gameId } = await startGame()

    expect(gameRow()).toMatchObject({
      id: gameId,
      name: 'Friday night',
      map_id: TEST_MAP_ID,
      status: 'in_progress',
      round_count: 0,
      finished_at: null,
      winner_player_id: null,
    })
    const seats = seatRows()
    expect(seats.map((row) => row.username)).toEqual(['Bence', 'Dane'])
    expect(seats.every((row) => row.left_at === null)).toBe(true)
    for (const seat of seats) {
      expect(pileCounts(seat.player_id as string)).toEqual([
        { pile: 'draw', total: DECK_INSTRUCTIONS.length - HAND_SIZE },
        { pile: 'hand', total: HAND_SIZE },
      ])
    }
  })

  it('is stored as abandoned once everyone has left', async () => {
    const { owner, guest } = await startGame()
    const beforeLeaving = standing(seatRows())

    await leave(owner)
    await leave(guest)

    expect(gameRow()).toMatchObject({ status: 'abandoned', winner_player_id: null })
    expect(gameRow().finished_at).toEqual(expect.any(Number))
    const seats = seatRows()
    expect(seats.every((row) => row.left_at !== null)).toBe(true)
    expect(standing(seats)).toEqual(beforeLeaving)
    expect(database.prepare('SELECT COUNT(*) AS total FROM card').get()!.total).toBe(0)
  })
})
