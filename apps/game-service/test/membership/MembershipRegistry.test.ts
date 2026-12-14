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
  return { gameId, setHandlers: () => {} } as unknown as AssemblySession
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
    registry.setActiveMembership('owner', { kind: 'lobby', lobbyId: lobby.lobbyId })

    expect(registry.getActiveMembership('owner')).toEqual({ kind: 'lobby', lobbyId: lobby.lobbyId })
    expect(registry.getCurrentLobby('owner')).toBe(session)
    expect(registry.getCurrentGame('owner')).toBeUndefined()
    expect(registry.getCurrentLobby('stranger')).toBeUndefined()

    registry.clearActiveMembership('owner')
    expect(registry.getActiveMembership('owner')).toBeUndefined()
    expect(registry.getCurrentLobby('owner')).toBeUndefined()
  })

  it('promotes a lobby to a game, moving every member, then removes the game by id', () => {
    const registry = new MembershipRegistry()
    const lobby = new Lobby('Lobby', { id: TEST_MAP_ID, maxPlayers: 6 }, user('owner'), DESIGNS, PALETTE)
    lobby.addMember(user('second'))
    const session = new LobbySession(io, lobby, catalogMap())
    registry.addLobby(session)
    registry.setActiveMembership('owner', { kind: 'lobby', lobbyId: lobby.lobbyId })
    registry.setActiveMembership('second', { kind: 'lobby', lobbyId: lobby.lobbyId })

    const gameSession = fakeGameSession('game-1', ['owner', 'second'])
    registry.promoteLobbyToGame(session, gameSession)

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
    registry.setActiveMembership('owner', { kind: 'assembly', gameId: 'game-1' })
    const gameSession = fakeGameSession('game-1', ['owner'])
    registry.promoteAssemblyToGame(assembly, gameSession)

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
      registry.setActiveMembership(userId, { kind: 'assembly', gameId: 'game-1' })
    }

    const gameSession = fakeGameSession('game-1', ['owner'])
    registry.promoteAssemblyToGame(assembly, gameSession)

    expect(registry.getAssembly('game-1')).toBeUndefined()
    expect(registry.getCurrentGame('owner')).toBe(gameSession)
    expect(registry.getActiveMembership('absent')).toBeUndefined()
  })
})
