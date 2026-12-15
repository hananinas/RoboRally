import { describe, expect, it } from 'vitest'
import { UpgradeCard } from '@/domain/game/index'
import { STARTING_ENERGY } from '@/domain/game/Player'
import { Integer } from '@/numbers'
import { createTestPlayer } from '../../fixtures.ts'

const hoverUnit = (id = 'hover-1') => new UpgradeCard(id, 'HOVER_UNIT')
const recharge = (id = 'recharge-1') => new UpgradeCard(id, 'RECHARGE')

describe('Player energy', () => {
  it('gains one energy by default, or the given amount', () => {
    const player = createTestPlayer()

    player.gainEnergy()
    player.gainEnergy(3)

    expect(player.energy).toBe(9)
  })

  it('spends energy only when the reserve covers the amount', () => {
    const player = createTestPlayer()
    player.gainEnergy(2)

    expect(player.spendEnergy(8)._unsafeUnwrapErr()).toBe('NOT_ENOUGH_ENERGY')
    expect(player.energy).toBe(7)
    expect(player.spendEnergy(7).isOk()).toBe(true)
    expect(player.energy).toBe(0)
    expect(player.spendEnergy(0).isOk()).toBe(true)
  })

  it.each([-1, 1.5, NaN, Infinity])('rejects the invalid energy amount %s', (amount) => {
    const player = createTestPlayer()

    expect(() => player.gainEnergy(amount)).toThrow(RangeError)
    expect(() => player.spendEnergy(amount)).toThrow(RangeError)
    expect(player.energy).toBe(STARTING_ENERGY)
  })
})

describe('Player upgrades', () => {
  it('reads each upgrade kind and cost from the rulebook catalog', () => {
    expect(hoverUnit()).toMatchObject({ upgrade: 'HOVER_UNIT', kind: 'PERMANENT', cost: 1 })
    expect(recharge()).toMatchObject({ upgrade: 'RECHARGE', kind: 'TEMPORARY', cost: 0 })
  })

  it('starts without upgrades and keeps them in the order they were added', () => {
    const player = createTestPlayer()
    expect(player.upgrades).toEqual([])

    const cards = [recharge(), hoverUnit()]
    for (const card of cards) expect(player.addUpgrade(card).isOk()).toBe(true)

    expect(player.upgrades).toEqual(cards)
    expect(Object.isFrozen(player.upgrades)).toBe(true)
    expect(player.hasUpgrade('HOVER_UNIT')).toBe(true)
  })

  it('holds at most three temporary upgrades', () => {
    const player = createTestPlayer()
    for (const id of ['r1', 'r2', 'r3']) expect(player.addUpgrade(recharge(id)).isOk()).toBe(true)

    expect(player.canAddUpgrade(recharge('r4'))._unsafeUnwrapErr()).toBe('UPGRADE_SLOTS_FULL')
    expect(player.addUpgrade(recharge('r4'))._unsafeUnwrapErr()).toBe('UPGRADE_SLOTS_FULL')
    expect(player.upgrades).toHaveLength(3)
    // Full temporary slots leave the permanent slots free.
    expect(player.addUpgrade(hoverUnit()).isOk()).toBe(true)
  })

  it('refuses a second copy of a permanent upgrade it already has', () => {
    const player = createTestPlayer()
    player.addUpgrade(hoverUnit('hover-1'))

    expect(player.addUpgrade(hoverUnit('hover-2'))._unsafeUnwrapErr()).toBe('ALREADY_OWNED')
    expect(player.upgrades.map(({ id }) => id)).toEqual(['hover-1'])
  })

  it('removes an upgrade by card id and reports a card it does not hold', () => {
    const player = createTestPlayer()
    const card = recharge()
    player.addUpgrade(card)

    expect(player.removeUpgrade('missing')).toBeUndefined()
    expect(player.removeUpgrade(card.id)).toBe(card)
    expect(player.upgrades).toEqual([])
    expect(player.hasUpgrade('RECHARGE')).toBe(false)
  })

  it('records its upgrades in the snapshot', () => {
    const player = createTestPlayer()
    player.addUpgrade(hoverUnit())

    expect(player.snapshot({ x: Integer(0), y: Integer(0) }).upgrades).toEqual([{ id: 'hover-1', upgrade: 'HOVER_UNIT' }])
  })
})
