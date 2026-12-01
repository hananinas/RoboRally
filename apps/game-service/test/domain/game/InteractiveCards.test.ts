import { describe, expect, it } from 'vitest'
import type { Instruction } from '@robo-rally/game-events'
import { Card } from '@/domain/game/Card'
import { Deck } from '@/domain/game/Deck'
import { Direction } from '@/domain/game/index'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlacement } from '../../fixtures.ts'
import { resolveRobotAction } from '../../activationTestHelper.js'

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

describe('Sandbox Routine', () => {
  it('offers all standard programming instructions', () => {
    const { game, player } = setup([
      'SANDBOX_ROUTINE',
      'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1',
    ])

    const choice = game.prepareNextChoice()

    expect(choice?.playerId).toBe(player.id)
    expect(choice?.registerIndex).toBe(0)
    expect(choice?.options).toHaveLength(7)
    expect(choice?.options).toEqual(expect.arrayContaining([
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

  const choice = game.prepareNextChoice()!

  game.chooseCardAction(player.id, {
    choiceId: choice.choiceId,
    instruction: 'MOVE_2',
  })._unsafeUnwrap()

  const { action } = resolveRobotAction(game)

  expect(action.resolvedInstruction).toBe('MOVE_2')
  expect(action.position.x).toBe(2)
  expect(game.pendingChoice).toBeNull()
})

describe('Weasel Routine', () => {
  it('only offers rotation instructions', () => {
    const { game } = setup([
      'WEASEL_ROUTINE',
      'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1',
    ])

    const choice = game.prepareNextChoice()

    expect(choice?.options).toEqual([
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

  const choice = game.prepareNextChoice()!

  game.chooseCardAction(player.id, {
    choiceId: choice.choiceId,
    instruction: 'TURN_LEFT',
  })._unsafeUnwrap()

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

    const choice = game.prepareNextChoice()!

    const result = game.chooseCardAction(player.id, {
      choiceId: choice.choiceId,
      instruction: 'MOVE_3',
    })

    expect(result.isErr()).toBe(true)
    expect(game.pendingChoice).not.toBeNull()
  })
})

it('prevents execution until an action is selected', () => {
  const { game } = setup([
    'SANDBOX_ROUTINE',
    'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1',
  ])

  game.prepareNextChoice()

  expect(() => game.executeNextAction()).toThrow(
    'An interactive card requires a choice before execution',
  )

  expect(game.pendingChoice).not.toBeNull()
})

it.each([
  ['SANDBOX_ROUTINE', 'AGAIN'],
  ['WEASEL_ROUTINE', 'REPEAT_ROUTINE'],
] as const)('asks for a fresh choice when %s is repeated by %s', (routine, repeat) => {
  const { game, player } = setup([routine, repeat, 'MOVE_1', 'MOVE_1', 'MOVE_1'])

  const first = game.prepareNextChoice()!
  game.chooseCardAction(player.id, { choiceId: first.choiceId, instruction: 'TURN_LEFT' })._unsafeUnwrap()
  expect(game.executeNextAction().action.resolvedInstruction).toBe('TURN_LEFT')
  expect(game.prepareNextChoice()).toBeNull()
  while (game.hasPendingEnvironment) game.executeNextStep()

  const second = game.prepareNextChoice()!
  expect(second).toMatchObject({ registerIndex: 1, instruction: routine, cardInstruction: repeat })
  expect(second.choiceId).not.toBe(first.choiceId)
  expect(game.registerViewsFor(player)[1]).toEqual({ kind: 'revealed', instruction: repeat })
  game.chooseCardAction(player.id, { choiceId: second.choiceId, instruction: 'TURN_RIGHT' })._unsafeUnwrap()
  expect(resolveRobotAction(game).action.resolvedInstruction).toBe('TURN_RIGHT')
})
