import type { GameInitialization, User } from '@robo-rally/game-events'
import { describe, expect, it } from 'vitest'
import { membershipReducer, type MembershipState } from './membershipState.ts'

const user: User = {
  userId: '00000000-0000-4000-8000-000000000001',
  username: ' Player ',
}

const joined: GameInitialization = {
  outcome: 'JOINED',
  assignment: {
    gameId: '00000000-0000-4000-8000-000000000002',
    playerId: '00000000-0000-4000-8000-000000000003',
    robotId: '00000000-0000-4000-8000-000000000004',
  },
  state: {
    gameId: '00000000-0000-4000-8000-000000000002',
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
    winner: null,
    upgradeShop: null,
  },
  hand: [],
  program: [null, null, null, null, null],
  programSubmitted: false,
}

const robot = { id: 'tank', name: 'Tank', icon: '' }
const lobby = {
  lobbyId: 'lobby-1', name: 'Lobby One',
  map: {
    id: 'd04a8035-abc8-4a5e-bffb-18f968043095', name: 'Test Map', icon: 'test-map-icon',
    difficulty: 'Beginner', gameLength: 'Medium', width: 16, height: 15,
  },
  ownerUserId: user.userId, playerCount: 1, maxPlayers: 6,
  players: [{ ...user, robotSpriteId: 'tank' as const, connected: true }], robots: [robot],
  colorPalette: ['#4d8deb', '#e55f5f', '#ffc107', '#4caf70', '#a67de0', '#db79a8'],
}
const browsing: MembershipState = { status: 'browsing', user, error: null }
const waiting: MembershipState = { status: 'waiting', user, lobby, error: null }

describe('lobby membership transitions', () => {
  it('discovers a membership on first connect before offering lobby actions', () => {
    const syncing = membershipReducer({ status: 'resyncing', user: null }, { type: 'sync-requested' })
    expect(syncing.status).toBe('resyncing')
    expect(membershipReducer(syncing, { type: 'membership-result', result: { outcome: 'NO_MEMBERSHIP', user } })).toEqual(browsing)
  })
  it('waits after creating or joining without entering gameplay', () => {
    const joining = membershipReducer(browsing, { type: 'lobby-requested', lobbyId: lobby.lobbyId })
    expect(membershipReducer(joining, { type: 'lobby-result', result: { outcome: 'LOBBY_JOINED', lobby } })).toEqual(waiting)
  })
  it('accepts start during a pending join, ignores duplicate starts and late lobby replies', () => {
    const joining = membershipReducer(browsing, { type: 'lobby-requested', lobbyId: lobby.lobbyId })
    const event = { type: 'game-started', lobbyId: lobby.lobbyId, initialization: joined } as const
    const playing = membershipReducer(joining, event)
    expect(playing.status).toBe('joined')
    expect(membershipReducer(playing, event)).toBe(playing)
    expect(membershipReducer(playing, { type: 'lobby-result', result: { outcome: 'LOBBY_JOINED', lobby } })).toBe(playing)
    expect(membershipReducer(playing, { type: 'lobby-updated', lobby })).toBe(playing)
  })
  it('ignores starts and updates for other lobbies', () => {
    expect(membershipReducer(waiting, { type: 'game-started', lobbyId: 'other', initialization: joined })).toBe(waiting)
    expect(membershipReducer(waiting, { type: 'lobby-updated', lobby: { ...lobby, lobbyId: 'other' } })).toBe(waiting)
  })
  it('applies ownership changes without leaving the waiting screen', () => {
    const next = membershipReducer(waiting, { type: 'lobby-updated', lobby: { ...lobby, ownerUserId: 'other' } })
    expect(next).toMatchObject({ status: 'waiting', lobby: { ownerUserId: 'other' } })
  })
  it('reconciles ambiguous commands to either lobby, game, or browsing', () => {
    const syncing = membershipReducer(waiting, { type: 'sync-requested' })
    expect(membershipReducer(syncing, { type: 'membership-result', result: { outcome: 'IN_LOBBY', lobby, user } })).toEqual(waiting)
    expect(membershipReducer(syncing, { type: 'membership-result', result: { outcome: 'IN_GAME', initialization: joined, user } })).toMatchObject({ status: 'joined', gameId: joined.assignment.gameId })
    expect(membershipReducer(syncing, { type: 'membership-result', result: { outcome: 'NO_MEMBERSHIP', user } })).toEqual(browsing)
  })
  it('retains identity when leaving and stops automatic reconciliation on error', () => {
    expect(membershipReducer(waiting, { type: 'left' })).toEqual(browsing)
    const syncing = membershipReducer(waiting, { type: 'disconnected' })
    expect(membershipReducer(syncing, { type: 'error', error: 'TIMEOUT' })).toMatchObject({ status: 'sync-failed', user })
  })
  it('returns failed joins to browsing with a useful error', () => {
    const joining = membershipReducer(browsing, { type: 'lobby-requested', lobbyId: lobby.lobbyId })
    expect(membershipReducer(joining, { type: 'lobby-result', result: { outcome: 'LOBBY_FULL' } })).toMatchObject({ status: 'browsing', error: 'LOBBY_FULL' })
  })
  it('resyncs from scratch on first connect, with no identity known yet', () => {
    const syncing = membershipReducer({ status: 'resyncing', user: null }, { type: 'sync-requested' })
    expect(syncing).toEqual({ status: 'resyncing', user: null })
    expect(membershipReducer(syncing, { type: 'error', error: 'TIMEOUT' })).toEqual({ status: 'sync-failed', user: null, error: 'TIMEOUT' })
  })
  it('keeps joined state across a recovered reconnect but resyncs after a real disconnect', () => {
    const joinedState: MembershipState = { status: 'joined', user, gameId: joined.assignment.gameId }
    expect(membershipReducer(joinedState, { type: 'disconnected' })).toBe(joinedState)
    expect(membershipReducer(joinedState, { type: 'sync-requested' })).toEqual({ status: 'resyncing', user })
  })

})
