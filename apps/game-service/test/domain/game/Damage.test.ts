import { isDamageInstruction, type Instruction } from '@robo-rally/game-events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UpgradeCard } from '@/domain/game/UpgradeCard'
import { Card } from '@/domain/game/Card'
import { DamageSupply } from '@/domain/game/DamageSupply'
import { Deck } from '@/domain/game/Deck'
import { Direction } from '@/domain/game/spatial'
import { Integer } from '@/numbers'
import { completeUpgrade, playRobotAction, resolveRobotAction, submitRebootFacing } from '../../activationTestHelper.ts'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlayerSnapshot } from '../../fixtures.ts'

const position = (x: number, y: number) => ({ x: Integer(x), y: Integer(y) })
const rebootPad = position(0, 1)

function setup(instructions: readonly Instruction[], others: readonly ReturnType<typeof position>[] = []) {
  vi.spyOn(Math, 'random').mockReturnValue(0)
  const cards = instructions.map((instruction, index) => new Card(`actor-${index}`, instruction))
  const deck = new Deck(cards)
  const actor = createTestPlayerSnapshot(position(1, 0), { deck })
  const receivers = others.map((target, index) => {
    const cards = Array.from({ length: 5 }, (_, i) => new Card(`receiver-${index}-${i}`, 'TURN_LEFT'))
    return { snapshot: createTestPlayerSnapshot(target, { deck: new Deck(cards) }), cards }
  })
  const game = createTestGame({
    board: createTestBoard(createEmptyTileGrid(10, 4), { ...position(0, 0), angle: 0 }, rebootPad),
    players: [actor, ...receivers.map(({ snapshot }) => snapshot)],
  })
  const [player, ...otherPlayers] = game.players
  game.submitProgram(player.id, cards.slice(0, 5).map(({ id }) => id))._unsafeUnwrap()
  for (const [index, receiver] of receivers.entries()) {
    game.submitProgram(otherPlayers[index].id, receiver.cards.map(({ id }) => id))._unsafeUnwrap()
  }
  return {
    game, player, cards, receivers: otherPlayers.map((player) => ({ player })),
    deck: {
      get snapshot() { return player.snapshot(position(1, 0)).deck },
      get cards() { return [...this.snapshot.drawPile, ...this.snapshot.discardPile] },
    },
  }
}

describe('damage cards', () => {
  afterEach(() => vi.restoreAllMocks())

  it.each(['AGAIN', 'REPEAT_ROUTINE'] as const)('draws a fresh command for %s after SPAM', (repeat) => {
    const { game, cards, deck, player } = setup([
      'SPAM', repeat, 'TURN_LEFT', 'TURN_RIGHT', 'TURN_LEFT',
      'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT',
      'TURN_RIGHT', 'U_TURN',
    ])
    expect(resolveRobotAction(game).action).toMatchObject({
      card: cards[0], resolvedInstruction: 'TURN_RIGHT', direction: Direction.EAST,
    })
    expect(resolveRobotAction(game).action).toMatchObject({
      card: cards[1], resolvedInstruction: 'U_TURN', direction: Direction.WEST,
    })
    expect(deck.cards).not.toContainEqual(cards[9])
    expect(deck.cards).not.toContainEqual(cards[10])

    for (let register = 2; register < 5; register++) resolveRobotAction(game)
    const owned = [...player.hand, ...deck.cards]
    expect(owned).not.toContainEqual(cards[0])
    expect(new Set(owned).size).toBe(cards.length - 1)
  })

  it('repeats the command drawn by an earlier Again without drawing a third card', () => {
    const { game, deck } = setup([
      'SPAM', 'AGAIN', 'REPEAT_ROUTINE', 'TURN_LEFT', 'TURN_LEFT',
      'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT',
      'TURN_RIGHT', 'U_TURN', 'TURN_LEFT',
    ])
    const actions = [resolveRobotAction(game), resolveRobotAction(game), resolveRobotAction(game)]
    expect(actions.map(({ action }) => action.resolvedInstruction)).toEqual(['TURN_RIGHT', 'U_TURN', 'U_TURN'])
    expect(deck.snapshot.drawPile.map(({ instruction }) => instruction)).toEqual(['TURN_LEFT'])
  })

  it('draws past Again when it is revealed as a replacement in register one', () => {
    const { game } = setup([
      'SPAM', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT',
      'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'AGAIN', 'U_TURN',
    ])
    expect(resolveRobotAction(game).action.resolvedInstruction).toBe('U_TURN')
  })

  it('resolves a drawn damage card before the replacement command', () => {
    const { game, cards, deck } = setup([
      'SPAM', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT',
      'TURN_RIGHT', 'TURN_RIGHT', 'TURN_RIGHT', 'TURN_RIGHT',
      'TROJAN_HORSE', 'U_TURN',
    ])
    expect(resolveRobotAction(game).action).toMatchObject({ card: cards[0], resolvedInstruction: 'U_TURN' })
    expect(deck.cards.filter(({ instruction }) => isDamageInstruction(instruction))
      .map(({ instruction }) => instruction)).toEqual(['SPAM', 'SPAM'])
  })

  it('gives Virus to other robots within six grid steps and executes a replacement', () => {
    const { game, cards, deck, receivers } = setup([
      'VIRUS', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_RIGHT',
    ], [position(5, 2), position(6, 2)])
    expect(resolveRobotAction(game).action).toMatchObject({
      card: cards[0], resolvedInstruction: 'TURN_RIGHT',
    })
    expect(receivers.map(({ player }) => player.heldDamage)).toEqual([['VIRUS'], []])
    expect(deck.cards.some(({ instruction }) => isDamageInstruction(instruction))).toBe(false)
  })

  it('reboots with Firewall without adding SPAM', () => {
    const { game, player } = setup(['WORM', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT'])
    player.addUpgrade(new UpgradeCard('firewall', 'FIREWALL'))._unsafeUnwrap()
    expect(resolveRobotAction(game).reboots).toHaveLength(1)
    expect(game.snapshot.damageSupply?.SPAM).toBe(38)
  })

  it('gains one energy when an Energy Routine runs', () => {
    const { game, player } = setup(['ENERGY_ROUTINE', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT'])
    const before = player.energy
    expect(resolveRobotAction(game).action.resolvedInstruction).toBe('POWER_UP')
    expect(player.energy).toBe(before + 1)
  })

  it('uses the normal reboot path for Worm, including SPAM and register cancellation', () => {
    const { game, player, cards, deck } = setup([
      'WORM', 'VIRUS', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_RIGHT',
    ])
    expect(resolveRobotAction(game)).toMatchObject({
      action: { card: cards[0], resolvedInstruction: undefined },
      reboots: [{ cause: 'WORM', fellAt: position(1, 0), landedAt: rebootPad }],
      roundConcluded: true,
    })
    expect(game.lastActivePhase).toBe('upgrade')
    completeUpgrade(game)
    expect(player.robot.direction).toBe(Direction.NORTH)
    expect(player.registers.slots).toEqual([null, null, null, null, null])
    expect(player.hand.filter(({ instruction }) => isDamageInstruction(instruction))
      .map(({ instruction }) => instruction)).toEqual(['VIRUS', 'SPAM', 'SPAM'])
    expect([...player.hand, ...deck.cards]).not.toContainEqual(cards[0])
    expect(game.snapshot.damageSupply?.SPAM).toBe(36)
  })

  it('reboots at the closest reboot pad when Worm is played near the start', () => {
    const start = position(1, 0)
    const next = position(2, 0)
    const board = createTestBoard(
      createEmptyTileGrid(4, 3), { ...position(0, 0), angle: 0 }, [rebootPad, position(3, 0)],
    )
    const instructions = ['MOVE_1', 'WORM', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT'] as const
    const program = instructions.map((instruction, index) => new Card(`start-${index}`, instruction))
    const actor = createTestPlayerSnapshot(start, { direction: Direction.EAST, deck: new Deck(program) })
    const game = createTestGame({ board, players: [actor] })
    const [player] = game.players
    game.submitProgram(player.id, program.map(({ id }) => id))._unsafeUnwrap()
    expect(resolveRobotAction(game).action.position).toEqual(next)
    expect(game.executeNextStep().type).toBe('reboot')
    submitRebootFacing(game, player.id, 'WEST')._unsafeUnwrap()
    expect(playRobotAction(game).reboots).toMatchObject([{ fellAt: next, landedAt: position(3, 0), direction: Direction.WEST }])
  })

  it('prepares an interactive replacement only once across repeated scheduler checks', () => {
    const { game, player, cards, deck } = setup([
      'TROJAN_HORSE', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT',
      'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT',
      'WEASEL_ROUTINE', 'U_TURN',
    ])
    const group = game.prepareNextDecisions()!
    expect(group.decisions[0]).toMatchObject({ kind: 'card', instruction: 'WEASEL_ROUTINE' })
    expect(game.prepareNextDecisions()).toBe(group)
    expect(player.heldDamage).toEqual(['SPAM', 'SPAM'])

    game.submitDecisions(player.id, {
      groupId: group.id,
      answers: [{ decisionId: group.decisions[0].id, option: 'TURN_RIGHT' }],
    })._unsafeUnwrap()
    expect(game.prepareNextDecisions()).toBeNull()
    expect(resolveRobotAction(game).action).toMatchObject({ card: cards[0], resolvedInstruction: 'TURN_RIGHT' })
    expect(deck.snapshot.drawPile.map(({ instruction }) => instruction)).toEqual(['U_TURN'])
  })

  it('saves the damage supply at the round boundary and returns held damage when a player leaves', () => {
    const { game, player } = setup(['MOVE_1', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT'])
    expect(resolveRobotAction(game).roundConcluded).toBe(true)
    completeUpgrade(game)
    const snapshot = game.snapshot
    expect(snapshot.damageSupply?.SPAM).toBe(36)
    expect(snapshot.players[0].hand.filter(({ instruction }) => instruction === 'SPAM')).toHaveLength(2)
    game.removePlayer(player.id)
    expect(game.snapshot.damageSupply?.SPAM).toBe(38)
  })

  it('lets the recipient select an available substitute before continuing a Virus chain', () => {
    const { game, receivers } = setup([
      'VIRUS', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT',
      'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'VIRUS', 'U_TURN',
    ], [position(3, 0)])
    const supply = game['damageSupply']
    while (supply.draw('VIRUS')) { /* empty stock */ }
    const group = game.prepareNextDecisions()!
    expect(group.playerId).toBe(receivers[0].player.id)
    expect(group.decisions[0]).toMatchObject({ kind: 'damage', options: ['SPAM', 'TROJAN_HORSE', 'WORM'] })
    const answer = { groupId: group.id, answers: [{ decisionId: group.decisions[0].id, option: 'TROJAN_HORSE' }] }
    expect(game.submitDecisions(game.players[0].id, answer)._unsafeUnwrapErr()).toBe('INVALID_DECISIONS')
    game.submitDecisions(receivers[0].player.id, answer)._unsafeUnwrap()
    expect(game.prepareNextDecisions()).toBeNull()
    expect(playRobotAction(game).action.resolvedInstruction).toBe('U_TURN')
    expect(receivers[0].player.heldDamage).toEqual(['TROJAN_HORSE', 'VIRUS'])
  })

  it('keeps Worm out of the supply until the penalty and facing are resolved', () => {
    const { game, player } = setup(['WORM', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT'])
    const supply = game['damageSupply']
    for (const type of supply.available) while (supply.draw(type)) { /* empty stock */ }
    expect(supply.snapshot.WORM).toBe(0)
    expect(game.executeNextStep().type).toBe('reboot')
    expect(game.pendingDecisions?.decisions[0]).toMatchObject({ kind: 'reboot', orientation: 'NORTH' })
    expect(player.heldDamage).toEqual([])
    submitRebootFacing(game, player.id, 'WEST')._unsafeUnwrap()
    expect(playRobotAction(game).reboots).toMatchObject([{ cause: 'WORM', direction: Direction.WEST }])
    expect(supply.snapshot.WORM).toBe(1)
    expect(player.damageCounts).toEqual({ drawPile: 0, discardPile: 0 })
  })

  it('tracks draw and discard counts without including damage in hand', () => {
    const deck = Deck.fromTemplate(['SPAM', 'WORM'])
    expect(deck.damageCounts).toEqual({ drawPile: 2, discardPile: 0 })
    deck.discard(deck.draw(1))
    expect(deck.damageCounts).toEqual({ drawPile: 1, discardPile: 1 })
    expect(deck.draw(2)).toHaveLength(2)
    expect(deck.damageCounts).toEqual({ drawPile: 0, discardPile: 0 })
  })

  it('reports the available piles and accepts returned cards', () => {
    const supply = new DamageSupply()
    const cards = Array.from({ length: 38 }, () => supply.draw('SPAM'))
    expect(cards.every((card) => card?.instruction === 'SPAM')).toBe(true)
    expect(supply.draw('SPAM')).toBeUndefined()
    expect(supply.available).toEqual(['TROJAN_HORSE', 'WORM', 'VIRUS'])
    supply.replenish('SPAM')
    expect(supply.draw('SPAM')).toMatchObject({ instruction: 'SPAM' })
  })
})
