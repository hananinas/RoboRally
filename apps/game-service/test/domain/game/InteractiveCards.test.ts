import { describe, expect, it } from 'vitest'
import type { DecisionGroup, Instruction } from '@robo-rally/game-events'
import { Card } from '@/domain/game/Card'
import { Deck } from '@/domain/game/Deck'
import { Direction, type Game } from '@/domain/game/index'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlacement } from '../../fixtures.ts'
import { playRobotAction, resolveRobotAction } from '../../activationTestHelper.js'

function setup(instructions: Instruction[]) {
  const position = { x: Integer(0), y: Integer(0) }
  const board = createTestBoard(createEmptyTileGrid(9, 1), { x: Integer(8), y: Integer(0), angle: 0 }, position)
  const cards = instructions.map(
    (instruction, index) =>
      new Card(`card-${index}`, instruction),
  )

  const placement = createTestPlacement(position, {
    direction: Direction.EAST,
    deck: new Deck(cards),
  })
  const { player } = placement
  const game = createTestGame({ board, players: [placement], deck: instructions })

  game.submitProgram(
    player.id,
    cards.map((card) => card.id),
  )._unsafeUnwrap()

  return { game, player }
}

function answer(game: Game, playerId: string, group: DecisionGroup, option: string) {
  return game.submitDecisions(playerId, {
    groupId: group.id,
    answers: [{ decisionId: group.decisions[0].id, option }],
  })
}

describe('Sandbox Routine', () => {
  it('offers all standard programming instructions', () => {
    const { game, player } = setup([
      'SANDBOX_ROUTINE',
      'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1',
    ])

    const choice = game.prepareNextDecisions()

    expect(choice?.playerId).toBe(player.id)
    expect(choice?.decisions[0].registerIndex).toBe(0)
    expect(choice?.decisions[0].options).toHaveLength(7)
    expect(choice?.decisions[0].options).toEqual(expect.arrayContaining([
      'MOVE_1',
      'MOVE_2',
      'MOVE_3',
      'BACK_UP',
      'TURN_LEFT',
      'TURN_RIGHT',
      'U_TURN',
    ]))
  })
})

it('executes the selected movement instruction', () => {
  const { game, player } = setup([
    'SANDBOX_ROUTINE',
    'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1',
  ])

  const choice = game.prepareNextDecisions()!

  answer(game, player.id, choice, 'MOVE_2')._unsafeUnwrap()

  const { action } = resolveRobotAction(game)

  expect(action.resolvedInstruction).toBe('MOVE_2')
  expect(action.position.x).toBe(2)
  expect(game.pendingDecisions).toBeNull()
})

it('rejects a second answer for an activation without consuming the decision', () => {
  const { game, player } = setup(['SANDBOX_ROUTINE', 'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1'])
  const group = game.prepareNextDecisions()!
  expect(group.decisions).toHaveLength(1)
  const decisionId = group.decisions[0].id
  expect(game.submitDecisions(player.id, {
    groupId: group.id,
    answers: [{ decisionId, option: 'MOVE_2' }, { decisionId, option: 'TURN_RIGHT' }],
  })._unsafeUnwrapErr()).toBe('INVALID_DECISIONS')
  expect(game.pendingDecisions).toEqual(group)

  answer(game, player.id, group, 'MOVE_2')._unsafeUnwrap()
  expect(resolveRobotAction(game).action.resolvedInstruction).toBe('MOVE_2')
})

describe('Weasel Routine', () => {
  it('only offers rotation instructions', () => {
    const { game } = setup([
      'WEASEL_ROUTINE',
      'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1',
    ])

    const choice = game.prepareNextDecisions()

    expect(choice?.decisions[0].options).toEqual([
      'TURN_LEFT',
      'TURN_RIGHT',
      'U_TURN',
    ])
  })
})

it('executes the selected rotation instruction', () => {
  const { game, player } = setup([
    'WEASEL_ROUTINE',
    'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1',
  ])

  const choice = game.prepareNextDecisions()!

  answer(game, player.id, choice, 'TURN_LEFT')._unsafeUnwrap()

  const { action } = resolveRobotAction(game)

  expect(action.resolvedInstruction).toBe('TURN_LEFT')
  expect(action.direction).toBe(Direction.NORTH)
  expect(action.position.x).toBe(0)
  expect(action.position.y).toBe(0)
})

describe('Interactive card validation', () => {
  it('rejects an instruction not offered by the card', () => {
    const { game, player } = setup([
      'WEASEL_ROUTINE',
      'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1',
    ])

    const choice = game.prepareNextDecisions()!

    const result = answer(game, player.id, choice, 'MOVE_3')

    expect(result.isErr()).toBe(true)
    expect(game.pendingDecisions).not.toBeNull()
  })
})

it('prevents execution until an action is selected', () => {
  const { game } = setup([
    'SANDBOX_ROUTINE',
    'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1',
  ])

  game.prepareNextDecisions()

  expect(() => game.executeNextStep()).toThrow(
    'An interactive card requires a choice before execution',
  )

  expect(game.pendingDecisions).not.toBeNull()
})

it.each([
  ['SANDBOX_ROUTINE', 'AGAIN'],
  ['WEASEL_ROUTINE', 'REPEAT_ROUTINE'],
] as const)('asks for a fresh choice when %s is repeated by %s', (routine, repeat) => {
  const { game, player } = setup([routine, repeat, 'MOVE_1', 'MOVE_1', 'MOVE_1'])

  const first = game.prepareNextDecisions()!
  answer(game, player.id, first, 'TURN_LEFT')._unsafeUnwrap()
  expect(playRobotAction(game).action.resolvedInstruction).toBe('TURN_LEFT')
  expect(game.prepareNextDecisions()).toBeNull()
  while (game.hasPendingEnvironment) game.executeNextStep()

  const second = game.prepareNextDecisions()!
  expect(second.decisions[0]).toMatchObject({ registerIndex: 1, instruction: routine })
  expect(second.id).not.toBe(first.id)
  expect(game.registerViewsFor(player)[1]).toEqual({ kind: 'revealed', instruction: repeat })
  answer(game, player.id, second, 'TURN_RIGHT')._unsafeUnwrap()
  expect(resolveRobotAction(game).action.resolvedInstruction).toBe('TURN_RIGHT')
})
