import { describe, expect, it } from 'vitest'
import { Direction } from '@/domain/game/spatial'
import { Roster } from '@/domain/game/Roster'
import { createTestPlayer, createTestRobot } from '../../fixtures.ts'

describe('Roster', () => {
  it('rejects a second player with the same id', () => {
    const first = createTestPlayer({ id: 'shared' })
    const second = createTestPlayer({ id: 'shared' })

    expect(() => new Roster([first, second])).toThrow(RangeError)
  })

  it('rejects a second player whose robot id is already on the roster', () => {
    const robot = createTestRobot({ id: 'shared-robot', direction: Direction.NORTH })
    const first = createTestPlayer({ id: 'first', robot })
    const second = createTestPlayer({ id: 'second', robot: createTestRobot({ id: 'shared-robot' }) })

    expect(() => new Roster([first, second])).toThrow(RangeError)
  })

  it('keeps players in the order they were added', () => {
    const players = ['a', 'b', 'c'].map((id) => createTestPlayer({ id }))

    expect(new Roster(players).players.map((player) => player.id)).toEqual(['a', 'b', 'c'])
  })

  it('reports an unknown player rather than throwing', () => {
    const roster = new Roster([createTestPlayer({ id: 'known' })])

    expect(roster.getPlayer('missing')._unsafeUnwrapErr()).toBe('PLAYER_NOT_IN_GAME')
    expect(roster.remove('missing')._unsafeUnwrapErr()).toBe('PLAYER_NOT_IN_GAME')
  })
})
