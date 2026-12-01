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
