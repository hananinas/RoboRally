import { resolveRobotAction } from '../../activationTestHelper.js'
import { describe, expect, it } from 'vitest'
import type { Instruction } from '@robo-rally/game-events'
import { Card } from '@/domain/game/Card'
import { Deck, HAND_SIZE } from '@/domain/game/Deck'
import { DECK_INSTRUCTIONS, Direction, EmptyTile, createBoard, createGame } from '@/domain/game/index'
import { EMPTY_MAP_LAYOUT } from '../../fixtures/boardLayouts.ts'
import { Integer } from '@/numbers'
import { addTestPlayer, createTestBoard, createTestGame, createTestPlayer, createTestRobot, instructionsOf } from '../../fixtures.ts'

function counts(instructions: readonly Instruction[]): Record<string, number> {
  const result: Record<string, number> = {}
  for (const instruction of instructions) result[instruction] = (result[instruction] ?? 0) + 1
  return result
}

describe('deck composition', () => {
  it('matches the RoboRally 2017 composition', () => {
    expect(counts(DECK_INSTRUCTIONS)).toEqual({
      MOVE_1: 4, MOVE_2: 3, MOVE_3: 1, BACK_UP: 1,
      TURN_RIGHT: 4, TURN_LEFT: 4, U_TURN: 1, AGAIN: 1,
      REPEAT_ROUTINE: 1,
      SANDBOX_ROUTINE: 1,
      SPEED_ROUTINE: 1,
      WEASEL_ROUTINE: 1,
    })
  })

  it('builds a private deck of freshly identified cards from the composition', () => {
    const cards = Deck.fromTemplate(DECK_INSTRUCTIONS).draw(DECK_INSTRUCTIONS.length)

    expect(counts(instructionsOf(cards))).toEqual(counts(DECK_INSTRUCTIONS))
    expect(new Set(cards.map((card) => card.id)).size).toBe(cards.length)
  })
})

describe('Deck', () => {
  it('draws distinct cards from the draw pile', () => {
    const deck = Deck.fromTemplate(DECK_INSTRUCTIONS)
    const hand = deck.draw(HAND_SIZE)
    expect(hand).toHaveLength(HAND_SIZE)
    expect(new Set(hand.map((card) => card.id)).size).toBe(HAND_SIZE)
    expect(deck.snapshot.drawPile).toHaveLength(DECK_INSTRUCTIONS.length - HAND_SIZE)
  })

  it('draws the remainder from the reshuffled discard pile when the draw pile runs short', () => {
    const cards = Array.from({ length: 12 }, (_, i) => new Card(`c${i}`, 'MOVE_1'))
    const deck = new Deck(cards)
    const first = deck.draw(9)
    deck.discard(first)
    const second = deck.draw(9)

    expect(second).toHaveLength(9)
    expect(new Set(second.map((card) => card.id)).size).toBe(9)
    const remaining = cards.filter((card) => !second.includes(card))
    expect(deck.snapshot.drawPile).toHaveLength(remaining.length)
    expect(deck.snapshot.discardPile).toEqual([])
    // The 3 cards left in the draw pile are always drawn.
    const leftover = cards.filter((card) => !first.includes(card))
    expect(leftover.every((card) => second.includes(card))).toBe(true)
  })

  it('draws everything available when the deck cannot fill a hand', () => {
    const deck = new Deck([new Card('a', 'MOVE_1'), new Card('b', 'MOVE_2')])
    expect(deck.draw(9)).toHaveLength(2)
    expect(deck.snapshot).toEqual({ drawPile: [], discardPile: [] })
  })
})

describe('Deck.remove', () => {
  it('removes a card from either pile', () => {
    const cards = ['a', 'b'].map((id) => new Card(id, 'MOVE_1'))
    const deck = new Deck(cards)
    deck.discard(deck.draw(1))

    expect(deck.remove('b')?.id).toBe('b')
    expect(deck.remove('a')?.id).toBe('a')
    expect(deck.remove('a')).toBeUndefined()
    expect(deck.snapshot).toEqual({ drawPile: [], discardPile: [] })
  })
})

describe('Game card cycle', () => {
  it('gives each player a private hand of nine and cycles cards through the discard pile', () => {
    const game = createGame(createBoard(EMPTY_MAP_LAYOUT), 'Test game')
    const first = addTestPlayer(game, 'red')
    const second = addTestPlayer(game, 'blue')
    expect(first.hand).toHaveLength(HAND_SIZE)
    const firstIds = new Set(first.hand.map((card) => card.id))
    expect(second.hand.some((card) => firstIds.has(card.id))).toBe(false)

    const program = first.hand.slice(0, 5).map((card) => card.id)
    expect(game.submitProgram(first.id, program).isOk()).toBe(true)
    // Unprogrammed cards are discarded; programmed ones sit in the registers, outside every pile.
    expect(first.hand).toEqual([])
    expect(first.registers.slots.map((card) => card?.id)).toEqual(program)
    expect(game.submitProgram(second.id, second.hand.slice(0, 5).map((card) => card.id)).isOk()).toBe(true)
    expect(game.lastActivePhase).toBe('activation')
    for (let i = 0; i < 10; i++) resolveRobotAction(game)

    expect(game.lastActivePhase).toBe('programming')
    expect(first.hand).toHaveLength(HAND_SIZE)
    // 19-card deck: 9 drawn, 10 left, so the next hand has no overlap with the previous one.
    expect(first.hand.some((card) => firstIds.has(card.id))).toBe(false)
    expect(first.registers.slots).toEqual([null, null, null, null, null])
  })
})

describe('Again card', () => {
  function setup(instructions: Instruction[]) {
    const board = createTestBoard(
      [Array.from({ length: 9 }, () => new EmptyTile())],
      { x: Integer(8), y: Integer(0), angle: 0 },
      { x: Integer(0), y: Integer(0) },
      [{ x: Integer(4), y: Integer(0) }],
    )
    const robot = createTestRobot({ direction: Direction.EAST })
    const cards = instructions.map((instruction, index) => new Card(`card-${index}`, instruction))
    const player = createTestPlayer({ robot, deck: new Deck(cards) })
    const position = { x: Integer(0), y: Integer(0) }
    const game = createTestGame({ board, players: [{ player, position }], deck: instructionsOf(cards) })
    return { game, player, cards }
  }

  function run(instructions: Instruction[]) {
    const { game, player, cards } = setup(instructions)
    game.submitProgram(player.id, cards.map((card) => card.id))._unsafeUnwrap()
    const results = cards.map(() => resolveRobotAction(game))
    return results.map(({ action }) => action)
  }

  it('repeats the previous register, including through consecutive Again cards', () => {
    expect(run(['MOVE_1', 'AGAIN', 'AGAIN', 'MOVE_2', 'AGAIN']).map((a) => a.position.x)).toEqual([1, 2, 3, 5, 7])
  })

  it('repeats a turn as a turn and reports what it resolved to', () => {
    const actions = run(['U_TURN', 'AGAIN', 'MOVE_1', 'AGAIN', 'AGAIN'])

    expect(actions.map((a) => a.direction)).toEqual([
      Direction.WEST, Direction.EAST, Direction.EAST, Direction.EAST, Direction.EAST,
    ])
    expect(actions.map((a) => a.resolvedInstruction)).toEqual([
      'U_TURN', 'U_TURN', 'MOVE_1', 'MOVE_1', 'MOVE_1',
    ])
  })

  it('rejects Again in register one and fills a timed-out program with a legal starter', () => {
    const { game, player, cards } = setup(['AGAIN', 'MOVE_1', 'AGAIN', 'AGAIN', 'AGAIN'])
    const ids = cards.map(({ id }) => id)
    expect(game.submitProgram(player.id, ids)._unsafeUnwrapErr()).toBe('INVALID_PROGRAM')
    expect(game.updateRegisters(player.id, [ids[0], null, null, null, null])._unsafeUnwrapErr()).toBe('INVALID_PROGRAM')
    game.updateRegisters(player.id, [null, ...ids.slice(1)])._unsafeUnwrap()
    expect(game.completePrograms()._unsafeUnwrap()[0].cards[0].instruction).toBe('MOVE_1')
  })
})
