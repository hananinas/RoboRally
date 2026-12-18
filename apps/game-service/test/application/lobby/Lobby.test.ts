import { describe, expect, it } from 'vitest'
import type { User } from '@robo-rally/game-events'
import { Lobby, type Designs, type Palette } from '@/application/lobby/Lobby'
import { TEST_MAP_ID, TEST_MAP_LAYOUT } from '../../fixtures/boardLayouts.ts'

const TEST_MAP = { id: TEST_MAP_ID, maxPlayers: TEST_MAP_LAYOUT.startTiles.length }
const ROBOT_ID = 'tank'
const DESIGNS: Designs = [ROBOT_ID, 'fork-clamp']
const PALETTE: Palette = ['#000001', '#000002', '#000003', '#000004', '#000005', '#000006', '#000007', '#000008']

function user(userId: string): User {
  return { userId, username: userId }
}

describe('Lobby', () => {
  it('generates its own id, a default name derived from it, and keeps the given map', () => {
    const lobby = new Lobby(undefined, TEST_MAP, user('owner'), DESIGNS, PALETTE)
    expect(lobby.name).toBe(`Lobby ${lobby.lobbyId.slice(0, 8)}`)
    expect(lobby.mapId).toBe(TEST_MAP_ID)
  })

  it('uses the given name when one is provided', () => {
    const lobby = new Lobby('Friday Night', TEST_MAP, user('owner'), DESIGNS, PALETTE)
    expect(lobby.name).toBe('Friday Night')
  })

  it('seeds the owner as the sole initial member', () => {
    const lobby = new Lobby('Lobby', TEST_MAP, user('owner'), DESIGNS, PALETTE)
    expect(lobby.size).toBe(1)
    expect(lobby.ownerUserId).toBe('owner')
    expect(lobby.getMember('owner')).toEqual({ user: user('owner'), robotDesignId: ROBOT_ID, colorHex: PALETTE[0] })
    expect(lobby.getMember('nobody')).toBeUndefined()
  })

  it('tracks members as they join and leave', () => {
    const lobby = new Lobby('Lobby', TEST_MAP, user('owner'), DESIGNS, PALETTE)
    lobby.addMember(user('second'))
    expect(lobby.size).toBe(2)
    expect(lobby.members).toEqual([
      { user: user('owner'), robotDesignId: ROBOT_ID, colorHex: PALETTE[0] },
      { user: user('second'), robotDesignId: ROBOT_ID, colorHex: PALETTE[1] },
    ])

    lobby.removeMember('second')
    expect(lobby.size).toBe(1)
    expect(lobby.getMember('second')).toBeUndefined()
  })

  it('transfers ownership to the next-earliest member when the owner leaves', () => {
    const lobby = new Lobby('Lobby', TEST_MAP, user('owner'), DESIGNS, PALETTE)
    lobby.addMember(user('second'))
    lobby.removeMember('owner')
    expect(lobby.ownerUserId).toBe('second')
  })

  it('caps players at the number of start tiles on its map', () => {
    const lobby = new Lobby('Lobby', TEST_MAP, user('owner'), DESIGNS, PALETTE)
    expect(lobby.maxPlayers).toBe(TEST_MAP_LAYOUT.startTiles.length)
  })

  it('caps players at the number of colours when they run out before the start tiles', () => {
    const twoColours: Palette = ['#000001', '#000002']
    const lobby = new Lobby('Lobby', TEST_MAP, user('owner'), DESIGNS, twoColours)

    expect(lobby.maxPlayers).toBe(2)
    expect(lobby.addMember(user('second')).isOk()).toBe(true)
    expect(lobby.addMember(user('third'))._unsafeUnwrapErr()).toBe('FULL')
    expect(lobby.size).toBe(2)
  })

  it('gives every member a colour of their own', () => {
    const lobby = new Lobby('Lobby', TEST_MAP, user('owner'), DESIGNS, PALETTE)
    for (let seat = 1; seat < lobby.maxPlayers; seat++) lobby.addMember(user(`player-${seat}`))

    const colours = lobby.members.map((member) => member.colorHex)
    expect(new Set(colours).size).toBe(lobby.maxPlayers)
    expect(colours.every((hex) => PALETTE.includes(hex))).toBe(true)
  })

  it('turns a member away only once membership reaches the player cap', () => {
    const lobby = new Lobby('Lobby', TEST_MAP, user('owner'), DESIGNS, PALETTE)
    for (let seat = 1; seat < lobby.maxPlayers; seat++) {
      expect(lobby.addMember(user(`player-${seat}`)).isOk(), `seat ${seat}`).toBe(true)
    }
    expect(lobby.size).toBe(lobby.maxPlayers)

    expect(lobby.addMember(user('last'))._unsafeUnwrapErr()).toBe('FULL')
    expect(lobby.size).toBe(lobby.maxPlayers)
  })
})
