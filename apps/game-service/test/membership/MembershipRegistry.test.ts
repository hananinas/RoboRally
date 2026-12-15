import { describe, expect, it, vi, type Mock } from 'vitest'
import type { User } from '@robo-rally/game-events'
import type { AssemblySession } from '@/transport/socketio/AssemblySession'
import type { GameSession } from '@/transport/socketio/gameSession/GameSession'
import type { GameSocketServer } from '@/transport/socketio/gameServer'
import { Lobby, type Designs, type Palette } from '@/domain/lobby/Lobby'
import { MembershipRegistry } from '@/membership/MembershipRegistry'
import type { CatalogMap } from '@/maps/MapCatalog'
import { LobbySession } from '@/transport/socketio/LobbySession'
import { TEST_MAP_ID } from '../fixtures/boardLayouts.ts'

const DESIGNS: Designs = ['tank']
const PALETTE: Palette = ['#000001', '#000002']

function user(userId: string): User {
  return { userId, username: userId }
}

function catalogMap(): CatalogMap {
  return {
    id: TEST_MAP_ID, name: 'Test Map', icon: 'icon',
    difficulty: 'Ungraded', gameLength: 'Ungraded', retired: false,
    board: {} as CatalogMap['board'],
  }
}

type FakeGameSession = GameSession & { goIdle: () => void; dispose: Mock }

// Captures the eviction callback the registry hands over, so a test can ring the alarm itself.
function fakeGameSession(gameId: string, memberUserIds: readonly string[] = []): FakeGameSession {
  const fake = {
    game: { id: gameId },
    gameId,
    memberUserIds,
    dispose: vi.fn(),
    goIdle: () => {},
    setHandlers(handlers: { onUnattended?: () => void }) {
      fake.goIdle = handlers.onUnattended ?? (() => {})
    },
  }
  return fake as unknown as FakeGameSession
}

function fakeAssemblySession(gameId: string): AssemblySession {
  return { gameId, setHandlers: () => {}, announceClosed: () => {} } as unknown as AssemblySession
}

// The registry only stores sessions, so it never reaches the server these are built with.
const io = {} as GameSocketServer

describe('MembershipRegistry', () => {
  it('tracks lobbies independently of active membership', () => {
    const registry = new MembershipRegistry()
    const lobby = new Lobby('Lobby', { id: TEST_MAP_ID, maxPlayers: 6 }, user('owner'), DESIGNS, PALETTE)
    const session = new LobbySession(io, lobby, catalogMap())
    registry.addLobby(session)

    expect(registry.getLobby(lobby.lobbyId)).toBe(session)
    expect(registry.lobbies).toEqual([session])

    registry.removeLobby(lobby.lobbyId)
    expect(registry.getLobby(lobby.lobbyId)).toBeUndefined()
    expect(registry.lobbies).toEqual([])
  })

  it("resolves a user's current lobby or game through their active membership", () => {
    const registry = new MembershipRegistry()
    const lobby = new Lobby('Lobby', { id: TEST_MAP_ID, maxPlayers: 6 }, user('owner'), DESIGNS, PALETTE)
    const session = new LobbySession(io, lobby, catalogMap())
    registry.addLobby(session)
    registry.enterMembership('owner', { kind: 'lobby', lobbyId: lobby.lobbyId })

    expect(registry.getActiveMembership('owner')).toEqual({ kind: 'lobby', lobbyId: lobby.lobbyId })
    expect(registry.getCurrentLobby('owner')).toBe(session)
    expect(registry.getCurrentGame('owner')).toBeUndefined()
    expect(registry.getCurrentLobby('stranger')).toBeUndefined()

    registry.clearActiveMembership('owner')
    expect(registry.getActiveMembership('owner')).toBeUndefined()
    expect(registry.getCurrentLobby('owner')).toBeUndefined()
  })

  it('refuses a second membership but accepts re-entering the one already held', () => {
    const registry = new MembershipRegistry()
    registry.enterMembership('owner', { kind: 'lobby', lobbyId: 'lobby-1' })

    registry.enterMembership('owner', { kind: 'lobby', lobbyId: 'lobby-1' })
    expect(registry.getActiveMembership('owner')).toEqual({ kind: 'lobby', lobbyId: 'lobby-1' })

    expect(() => registry.enterMembership('owner', { kind: 'lobby', lobbyId: 'lobby-2' })).toThrow()
    expect(() => registry.enterMembership('owner', { kind: 'assembly', gameId: 'game-1' })).toThrow()
    expect(registry.getActiveMembership('owner')).toEqual({ kind: 'lobby', lobbyId: 'lobby-1' })
  })

  it('refuses a membership of another kind carrying the same id', () => {
    const registry = new MembershipRegistry()
    registry.enterMembership('owner', { kind: 'assembly', gameId: 'game-1' })

    expect(() => registry.enterMembership('owner', { kind: 'game', gameId: 'game-1' })).toThrow()
  })

  it('promotes a lobby to a game, moving every member, then removes the game by id', () => {
    const registry = new MembershipRegistry()
    const lobby = new Lobby('Lobby', { id: TEST_MAP_ID, maxPlayers: 6 }, user('owner'), DESIGNS, PALETTE)
    lobby.addMember(user('second'))
    const session = new LobbySession(io, lobby, catalogMap())
    registry.addLobby(session)
    registry.enterMembership('owner', { kind: 'lobby', lobbyId: lobby.lobbyId })
    registry.enterMembership('second', { kind: 'lobby', lobbyId: lobby.lobbyId })

    const gameSession = fakeGameSession('game-1', ['owner', 'second'])
    registry.replaceLobbyWithGame(session, gameSession)

    expect(registry.getLobby(lobby.lobbyId)).toBeUndefined()
    expect(registry.lobbies).toEqual([])
    expect(registry.games).toEqual([gameSession])
    for (const userId of ['owner', 'second']) {
      expect(registry.getCurrentGame(userId)).toBe(gameSession)
      expect(registry.getActiveMembership(userId)).toEqual({ kind: 'game', gameId: 'game-1' })
    }

    registry.removeGame('game-1')
    expect(registry.games).toEqual([])
    expect(registry.getCurrentGame('owner')).toBeUndefined()
  })

  it('drops an idle game and releases the memberships pointing at it', () => {
    const registry = new MembershipRegistry()
    const assembly = fakeAssemblySession('game-1')
    registry.addAssembly(assembly)
    registry.enterMembership('owner', { kind: 'assembly', gameId: 'game-1' })
    const gameSession = fakeGameSession('game-1', ['owner'])
    registry.replaceAssemblyWithGame(assembly, gameSession)

    gameSession.goIdle()

    expect(registry.games).toEqual([])
    expect(registry.getActiveMembership('owner')).toBeUndefined()
    expect(gameSession.dispose).toHaveBeenCalledOnce()
  })

  it('promotes an assembly to a game, leaving nobody it did not seat', () => {
    const registry = new MembershipRegistry()
    const assembly = fakeAssemblySession('game-1')
    registry.addAssembly(assembly)
    for (const userId of ['owner', 'absent']) {
      registry.enterMembership(userId, { kind: 'assembly', gameId: 'game-1' })
    }

    const gameSession = fakeGameSession('game-1', ['owner'])
    registry.replaceAssemblyWithGame(assembly, gameSession)

    expect(registry.getAssembly('game-1')).toBeUndefined()
    expect(registry.getCurrentGame('owner')).toBe(gameSession)
    expect(registry.getActiveMembership('absent')).toBeUndefined()
  })
})
