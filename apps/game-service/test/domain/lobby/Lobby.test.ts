import { describe, expect, it } from 'vitest'
import type { User } from '@robo-rally/game-events'
import { Lobby } from '@/domain/lobby/Lobby'
import { TEST_MAP_ID, TEST_MAP_LAYOUT } from '../../fixtures/boardLayouts.ts'

const TEST_MAP = { id: TEST_MAP_ID, maxPlayers: TEST_MAP_LAYOUT.startTiles.length }
const ROBOT_ID = 'tank'
const NO_COLOURS: readonly string[] = []

function user(userId: string): User {
  return { userId, username: userId }
}

describe('Lobby', () => {
  it('generates its own id, a default name derived from it, and keeps the given map', () => {
    const lobby = new Lobby(undefined, TEST_MAP, user('owner'), ROBOT_ID, NO_COLOURS)
    expect(lobby.name).toBe(`Lobby ${lobby.lobbyId.slice(0, 8)}`)
    expect(lobby.mapId).toBe(TEST_MAP_ID)
  })

  it('uses the given name when one is provided', () => {
    const lobby = new Lobby('Friday Night', TEST_MAP, user('owner'), ROBOT_ID, NO_COLOURS)
    expect(lobby.name).toBe('Friday Night')
  })

  it('seeds the owner as the sole initial member', () => {
    const lobby = new Lobby('Lobby', TEST_MAP, user('owner'), ROBOT_ID, NO_COLOURS)
    expect(lobby.size).toBe(1)
    expect(lobby.ownerUserId).toBe('owner')
    expect(lobby.getMember('owner')).toEqual({ user: user('owner'), robotSpriteId: ROBOT_ID })
    expect(lobby.getMember('nobody')).toBeUndefined()
  })

  it('tracks members as they join and leave', () => {
    const lobby = new Lobby('Lobby', TEST_MAP, user('owner'), ROBOT_ID, NO_COLOURS)
    lobby.addMember(user('second'), ROBOT_ID, NO_COLOURS)
    expect(lobby.size).toBe(2)
    expect(lobby.members).toEqual([
      { user: user('owner'), robotSpriteId: ROBOT_ID },
      { user: user('second'), robotSpriteId: ROBOT_ID },
    ])

    lobby.removeMember('second')
    expect(lobby.size).toBe(1)
    expect(lobby.getMember('second')).toBeUndefined()
  })

  it('transfers ownership to the next-earliest member when the owner leaves', () => {
    const lobby = new Lobby('Lobby', TEST_MAP, user('owner'), ROBOT_ID, NO_COLOURS)
    lobby.addMember(user('second'), ROBOT_ID, NO_COLOURS)
    lobby.removeMember('owner')
    expect(lobby.ownerUserId).toBe('second')
  })

  it('caps players at the number of start tiles on its map', () => {
    const lobby = new Lobby('Lobby', TEST_MAP, user('owner'), ROBOT_ID, NO_COLOURS)
    expect(lobby.maxPlayers).toBe(TEST_MAP_LAYOUT.startTiles.length)
  })

  it('reports full only once membership reaches the player cap', () => {
    const lobby = new Lobby('Lobby', TEST_MAP, user('owner'), ROBOT_ID, NO_COLOURS)
    for (let i = 1; i < lobby.maxPlayers - 1; i++) lobby.addMember(user(`player-${i}`), ROBOT_ID, NO_COLOURS)
    expect(lobby.isFull).toBe(false)

    lobby.addMember(user('last'), ROBOT_ID, NO_COLOURS)
    expect(lobby.size).toBe(lobby.maxPlayers)
    expect(lobby.isFull).toBe(true)
  })
})
