import type { GameInitialization, User } from '@robo-rally/game-events'
import { describe, expect, it } from 'vitest'
import { membershipReducer, type MembershipState } from '../../../../src/domain/membership/membershipState.ts'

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
    currentRound: 1,
    winner: null,
    upgradeShop: null,
  },
  hand: [],
  program: [null, null, null, null, null],
  programSubmitted: false,
}

const lobby = {
  lobbyId: 'lobby-1', name: 'Lobby One',
  mapId: 'd04a8035-abc8-4a5e-bffb-18f968043095',
  ownerUserId: user.userId, playerCount: 1, maxPlayers: 6,
  players: [{ ...user, robotDesignId: 'tank' as const, colorHex: '#4d8deb', connected: true }],
}
const browsing: MembershipState = { status: 'browsing', user, error: null }
const inLobby: MembershipState = { status: 'in-lobby', user, lobby, error: null }

const assembly = {
  gameId: '00000000-0000-4000-8000-000000000002',
  name: 'Friday night',
  mapId: 'd04a8035-abc8-4a5e-bffb-18f968043095',
  roundCount: 4,
  ownerUserId: user.userId,
  seats: [{
    userId: user.userId, username: user.username, robotDesignId: 'tank' as const,
    colorHex: '#4d8deb', lastCheckpoint: 1, presence: 'CONNECTED' as const,
  }],
}
const inAssembly: MembershipState = { status: 'in-assembly', user, assembly, error: null }

describe('lobby membership transitions', () => {
  it('discovers a membership on first connect before offering lobby actions', () => {
    const syncing = membershipReducer({ status: 'resyncing', user: null }, { type: 'sync-requested' })
    expect(syncing.status).toBe('resyncing')
    expect(membershipReducer(syncing, { type: 'membership-result', result: { outcome: 'NO_MEMBERSHIP', user } })).toEqual(browsing)
  })
  it('waits after creating or joining without entering gameplay', () => {
    const joining = membershipReducer(browsing, { type: 'lobby-requested', lobbyId: lobby.lobbyId })
    expect(membershipReducer(joining, { type: 'lobby-result', result: { outcome: 'LOBBY_JOINED', lobby } })).toEqual(inLobby)
  })
  it('accepts start during a pending join, ignores duplicate starts and late lobby replies', () => {
    const joining = membershipReducer(browsing, { type: 'lobby-requested', lobbyId: lobby.lobbyId })
    const event = { type: 'game.started', payload: { initialization: joined } } as const
    const playing = membershipReducer(joining, event)
    expect(playing.status).toBe('in-game')
    expect(membershipReducer(playing, event)).toBe(playing)
    expect(membershipReducer(playing, { type: 'lobby-result', result: { outcome: 'LOBBY_JOINED', lobby } })).toBe(playing)
    expect(membershipReducer(playing, { type: 'lobby.updated', payload: { lobby } })).toBe(playing)
  })
  it('ignores updates for other lobbies', () => {
    expect(membershipReducer(inLobby, { type: 'lobby.updated', payload: { lobby: { ...lobby, lobbyId: 'other' } } })).toBe(inLobby)
  })
  it('applies ownership changes without leaving the lobby', () => {
    const next = membershipReducer(inLobby, { type: 'lobby.updated', payload: { lobby: { ...lobby, ownerUserId: 'other' } } })
    expect(next).toMatchObject({ status: 'in-lobby', lobby: { ownerUserId: 'other' } })
  })
  it('reconciles ambiguous commands to either lobby, game, or browsing', () => {
    const syncing = membershipReducer(inLobby, { type: 'sync-requested' })
    expect(membershipReducer(syncing, { type: 'membership-result', result: { outcome: 'IN_LOBBY', lobby, user } })).toEqual(inLobby)
    expect(membershipReducer(syncing, { type: 'membership-result', result: { outcome: 'IN_GAME', initialization: joined, user } })).toMatchObject({ status: 'in-game', gameId: joined.assignment.gameId })
    expect(membershipReducer(syncing, { type: 'membership-result', result: { outcome: 'NO_MEMBERSHIP', user } })).toEqual(browsing)
  })
  it('retains identity when leaving and stops automatic reconciliation on error', () => {
    expect(membershipReducer(inLobby, { type: 'left' })).toEqual(browsing)
    const syncing = membershipReducer(inLobby, { type: 'disconnected' })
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
  it('keeps the game across a recovered reconnect but resyncs after a real disconnect', () => {
    const inGame: MembershipState = { status: 'in-game', user, gameId: joined.assignment.gameId }
    expect(membershipReducer(inGame, { type: 'disconnected' })).toBe(inGame)
    expect(membershipReducer(inGame, { type: 'sync-requested' })).toEqual({ status: 'resyncing', user })
  })

})

describe('assembly transitions', () => {
  it('opens an assembly from browsing and returns a refused one with its reason', () => {
    expect(membershipReducer(browsing, { type: 'reopen-result', result: { outcome: 'ASSEMBLING', assembly } }))
      .toEqual(inAssembly)
    expect(membershipReducer(browsing, { type: 'reopen-result', result: { outcome: 'GAME_ENDED' } }))
      .toMatchObject({ status: 'browsing', error: 'GAME_ENDED' })
  })

  it('takes roster updates for the assembly it is in, and ignores another one', () => {
    const away = { ...assembly, seats: [{ ...assembly.seats[0]!, presence: 'RECONNECTING' as const }] }
    const stale = membershipReducer(inAssembly, { type: 'error', error: 'ROSTER_CHANGED' })
    expect(membershipReducer(stale, { type: 'game.assemblyUpdated', payload: { assembly: away } }))
      .toMatchObject({ status: 'in-assembly', assembly: away, error: null })
    expect(membershipReducer(inAssembly, { type: 'game.assemblyUpdated', payload: { assembly: { ...away, gameId: 'other' } } }))
      .toBe(inAssembly)
  })

  it('joins the game when the owner continues it', () => {
    expect(membershipReducer(inAssembly, { type: 'game.started', payload: { initialization: joined } }))
      .toEqual({ status: 'in-game', user, gameId: joined.assignment.gameId })
  })

  it('restores an assembly after a reconnect, and returns to browsing on backing out', () => {
    const syncing = membershipReducer(inAssembly, { type: 'disconnected' })
    expect(membershipReducer(syncing, { type: 'membership-result', result: { outcome: 'IN_ASSEMBLY', assembly, user } }))
      .toEqual(inAssembly)
    expect(membershipReducer(inAssembly, { type: 'left' })).toEqual(browsing)
  })
})
