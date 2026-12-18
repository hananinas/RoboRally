import type { GameInitialization, User } from '@robo-rally/game-events'
import { vi } from 'vitest'
import type { Commands } from '../../../src/application/commands.ts'
import { createSessionStore, type SessionStore, type SessionEvent } from '../../../src/application/session.ts'

export const user: User = { userId: '00000000-0000-4000-8000-000000000001', username: 'Player' }
export const gameId = '00000000-0000-4000-8000-000000000002'

export const initialization: GameInitialization = {
  outcome: 'JOINED',
  assignment: {
    gameId,
    playerId: '00000000-0000-4000-8000-000000000003',
    robotId: '00000000-0000-4000-8000-000000000004',
  },
  state: {
    gameId,
    upgradeShop: null,
    serverTime: 0,
    programmingTimer: { status: 'IDLE' },
    antenna: { x: 0, y: 0, angle: Math.PI / 2 },
    board: { width: 1, height: 1, tiles: [] },
    robots: [],
    players: [],
    phase: 'PROGRAMMING',
    paused: false,
    aborted: false,
    checkpointCount: 0,
    currentRound: 1,
    winner: null,
  },
  hand: [],
  program: [null, null, null, null, null],
  programSubmitted: false,
}

export const lobby = {
  lobbyId: 'lobby-1', name: 'Lobby One',
  mapId: 'd04a8035-abc8-4a5e-bffb-18f968043095',
  ownerUserId: user.userId, playerCount: 1, maxPlayers: 6,
  players: [{ ...user, robotDesignId: 'tank' as const, colorHex: '#4d8deb', connected: true }],
}

export const assembly = {
  gameId,
  name: 'Friday night',
  mapId: 'd04a8035-abc8-4a5e-bffb-18f968043095',
  roundCount: 4,
  ownerUserId: user.userId,
  seats: [
    { userId: user.userId, username: user.username, robotDesignId: 'tank' as const, colorHex: '#4d8deb', lastCheckpoint: 1, presence: 'CONNECTED' as const },
    { userId: 'other', username: 'Other', robotDesignId: 'tank' as const, colorHex: '#eb4d4d', lastCheckpoint: 1, presence: 'ABSENT' as const },
  ],
}


export const synced: SessionEvent = { type: 'membership-result', result: { outcome: 'NO_MEMBERSHIP', user } }

/** A session whose connection is open and which was handed the given events. */
export function connectedStore(...events: SessionEvent[]): SessionStore {
  const store = createSessionStore()
  store.send({ type: 'connected', recovered: false })
  for (const event of events) store.send(event)
  return store
}

export const browsing = () => connectedStore(synced)
export const inLobby = () => connectedStore(
  synced, { type: 'lobby-requested', lobbyId: 'lobby-1' }, { type: 'lobby-result', result: { outcome: 'LOBBY_JOINED', lobby } },
)
export const inGame = () => connectedStore({ type: 'membership-result', result: { outcome: 'IN_GAME', user, initialization } })

/** Commands that fail the test when called, unless the test supplies them. */
export function stubCommands(overrides: { [Group in keyof Commands]?: Partial<Commands[Group]> } = {}): Commands {
  const unexpected = () => vi.fn(() => Promise.reject(new Error('unexpected command')))
  const group = <G extends keyof Commands>(name: G, members: readonly (keyof Commands[G])[]) =>
    Object.fromEntries(members.map((member) => [member, overrides[name]?.[member] ?? unexpected()])) as unknown as Commands[G]
  return {
    membership: group('membership', ['get']),
    lobby: group('lobby', ['list', 'create', 'join', 'selectRobot', 'start', 'leave']),
    assembly: group('assembly', ['reopen', 'start', 'detach']),
    game: group('game', ['updateRegisters', 'submitDecisions', 'vote', 'leave', 'getClock']),
    program: group('program', ['submit']),
    upgrade: group('upgrade', ['done', 'buy', 'use']),
  }
}

/** Resolves once pending promise callbacks have run. */
export const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
