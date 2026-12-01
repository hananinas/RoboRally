import { describe, expect, it } from 'vitest'
import type { Instruction } from '@robo-rally/game-events'
import { Card, Deck, Direction, type Game } from '@/domain/game/index'
import { PlayerDecision } from '@/domain/game/PlayerDecision'
import { Integer } from '@/numbers'
import { resolveRobotAction } from '../../activationTestHelper.ts'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlacement } from '../../fixtures.ts'

function setup(instructions: Instruction[], withSecondPlayer = false) {
  const board = createTestBoard(createEmptyTileGrid(10, 2),
    { x: Integer(9), y: Integer(0), angle: 0 }, { x: Integer(0), y: Integer(0) })
  const program = [...instructions, ...Array<Instruction>(5 - instructions.length).fill('MOVE_1')]
  const cards = program.map((instruction, index) => new Card(`card-${index}`, instruction))
  const placement = createTestPlacement({ x: Integer(0), y: Integer(0) }, {
    direction: Direction.EAST,
    deck: new Deck(cards),
  })
  const players = [placement]
  if (withSecondPlayer) {
    players.push(createTestPlacement({ x: Integer(0), y: Integer(1) }, { direction: Direction.EAST, deck: new Deck(cards) }))
  }
  const game = createTestGame({ board, players, deck: program })
  for (const { player } of players) game.submitProgram(player.id, cards.map(({ id }) => id))._unsafeUnwrap()
  return { game, player: placement.player }
}

function pendingStep(game: Game) {
  const step = game.executeNextStep()
  if (step.type !== 'decision') throw new Error('Expected a pending decision')
  return step.decision
}

describe('special programming cards', () => {
  it('lets Sandbox select a base instruction and repeats the resolved action without another prompt', () => {
    const { game, player } = setup(['SANDBOX_ROUTINE', 'REPEAT_ROUTINE', 'AGAIN'])
    const decision = pendingStep(game)
    expect(decision.playerId).toBe(player.id)
    expect(decision.options).toEqual(['MOVE_1', 'MOVE_2', 'MOVE_3', 'BACK_UP', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN'])
    expect(pendingStep(game)).toBe(decision)
    expect(game.getRobotPosition(player.robot.id).x).toBe(0)
    game.respondToDecision(player.id, decision.id, 'MOVE_2')._unsafeUnwrap()
    expect(game.pendingDecision).toBeNull()
    expect(game.respondToDecision(player.id, decision.id, 'MOVE_2')._unsafeUnwrapErr()).toBe('INVALID_DECISION')

    for (const x of [2, 4, 6]) {
      expect(resolveRobotAction(game).action).toMatchObject({ resolvedInstruction: 'MOVE_2', position: { x } })
    }
  })

  it('rejects invalid Weasel replies and preserves the prompt through a pause', () => {
    const { game, player } = setup(['WEASEL_ROUTINE'])
    const decision = pendingStep(game)
    expect(decision.options).toEqual(['TURN_LEFT', 'TURN_RIGHT', 'U_TURN'])
    expect(game.respondToDecision('other-player', decision.id, 'TURN_LEFT')._unsafeUnwrapErr()).toBe('INVALID_DECISION')
    expect(game.respondToDecision(player.id, 'stale-id', 'TURN_LEFT')._unsafeUnwrapErr()).toBe('INVALID_DECISION')
    expect(game.respondToDecision(player.id, decision.id, 'MOVE_3')._unsafeUnwrapErr()).toBe('INVALID_DECISION')
    game.pause()._unsafeUnwrap()
    expect(game.respondToDecision(player.id, decision.id, 'TURN_LEFT')._unsafeUnwrapErr()).toBe('GAME_PAUSED')
    expect(game.pendingDecision).toBe(decision)
    game.resume()._unsafeUnwrap()
    game.respondToDecision(player.id, decision.id, 'TURN_LEFT')._unsafeUnwrap()
    expect(resolveRobotAction(game).action).toMatchObject({
      resolvedInstruction: 'TURN_LEFT', direction: Direction.NORTH, position: { x: 0, y: 0 },
    })
  })

  it('resolves Speed and a first-register Repeat automatically', () => {
    const { game } = setup(['REPEAT_ROUTINE', 'SPEED_ROUTINE'])
    expect(resolveRobotAction(game).action.resolvedInstruction).toBeUndefined()
    expect(resolveRobotAction(game).action).toMatchObject({ resolvedInstruction: 'MOVE_3', position: { x: 3 } })
  })

  it('clears the departing player’s decision and advances to the next player', () => {
    const { game, player } = setup(['SANDBOX_ROUTINE'], true)
    const previous = pendingStep(game)
    expect(previous.playerId).toBe(player.id)
    expect(game.removePlayer(player.id).roundConcluded).toBe(false)
    expect(game.pendingDecision).toBeNull()
    const next = pendingStep(game)
    expect(next.playerId).toBe(game.players[0].id)
    expect(next.id).not.toBe(previous.id)
    expect(game.respondToDecision(next.playerId, previous.id, 'MOVE_1')._unsafeUnwrapErr()).toBe('INVALID_DECISION')
    game.respondToDecision(next.playerId, next.id, 'MOVE_1')._unsafeUnwrap()
    expect(resolveRobotAction(game).action.resolvedInstruction).toBe('MOVE_1')
  })

  it('uses the selected option ID even if the choices are reordered', () => {
    const decisions = new PlayerDecision()
    const prompt = decisions.request('player', ['one', 'two'])._unsafeUnwrapErr()
    decisions.respond('player', prompt.id, 'two')._unsafeUnwrap()
    expect(decisions.request('player', ['two', 'one'])._unsafeUnwrap()).toBe('two')
  })
})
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
