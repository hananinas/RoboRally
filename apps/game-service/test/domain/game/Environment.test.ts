import { describe, expect, it } from 'vitest'
import { Card, Deck, Direction, EmptyTile, LaserTile, type Tile } from '@/domain/game/index'
import { Integer } from '@/numbers'
import { resolveEnvironment } from '../../activationTestHelper.ts'
import { createTestBoard, createTestGame, createTestPlacement, instructionsOf } from '../../fixtures.ts'

function createGame(count = 2, emitter?: { row: number; strength: 1 | 2 | 3 }) {
  const tiles: Tile[][] = Array.from({ length: 3 }, () => Array.from({ length: 5 }, () => new EmptyTile()))
  tiles[1][1] = new EmptyTile([], 1)
  tiles[2][2] = new EmptyTile([], 2)
  if (emitter) tiles[emitter.row][4] = new LaserTile(Direction.WEST, emitter.strength)
  const board = createTestBoard(tiles, { x: Integer(0), y: Integer(0), angle: 0 }, { x: Integer(0), y: Integer(2) }, [{ x: Integer(3), y: Integer(1) }])
  const cards = Array.from({ length: 5 }, (_, index) => new Card(`card-${index}`, 'TURN_LEFT'))
  const placements = Array.from({ length: count }, (_, index) =>
    createTestPlacement({ x: Integer(index + 1), y: Integer(1) }, { direction: Direction.NORTH, deck: new Deck(cards) }))
  const players = placements.map(({ player }) => player)
  const game = createTestGame({ board, players: placements, deck: instructionsOf(cards) })
  for (const player of players) game.submitProgram(player.id, cards.map((card) => card.id))._unsafeUnwrap()
  return { game, players, cards }
}

describe('environment execution', () => {
  it('runs robot lasers after gears and any board lasers, before checkpoints', () => {
    const kinds = (lasers: boolean) => {
      const { game, players } = createGame(2, lasers ? { row: 2, strength: 3 } : undefined)
      for (const _player of players) game.executeNextStep()
      const steps: string[] = []
      while (game.hasPendingEnvironment) {
        const step = game.executeNextStep()
        if (step.type === 'environment') steps.push(step.result.kind)
      }
      return steps
    }

    const conveyors = ['CONVEYORS', 'CONVEYORS', 'CONVEYORS']
    expect(kinds(true)).toEqual([...conveyors, 'GEARS', 'LASERS', 'ROBOT_LASERS', 'CHECKPOINTS'])
    expect(kinds(false)).toEqual([...conveyors, 'GEARS', 'ROBOT_LASERS', 'CHECKPOINTS'])
  })

  it('reports each laser beam with where it ends', () => {
    const { game, players } = createGame(2, { row: 2, strength: 3 })
    for (const _player of players) game.executeNextStep()
    for (let step = 0; step < 4; step++) game.executeNextStep()
    expect(game.executeNextStep()).toEqual({
      type: 'environment',
      result: {
        kind: 'LASERS', roundConcluded: false, declaredWinner: null,
        beams: [{
          origin: { x: 4, y: 2 }, direction: Direction.WEST, strength: 3,
          cells: 4, end: 'EDGE',
        }],
      },
    })
  })

  it.each([1, 2, 3] as const)('deals %i SPAM from the board and one from a robot in the same register', (strength) => {
    const { game, players: [left, right] } = createGame(2, { row: 1, strength })
    // Both robots turn west. The board hits the right robot, which then shoots the left robot.
    while (!game.hasPendingEnvironment) game.executeNextStep()
    for (const kind of ['CONVEYORS', 'CONVEYORS', 'CONVEYORS', 'GEARS', 'LASERS']) {
      expect(game.executeNextStep().result).toMatchObject({ kind })
    }
    expect(right.heldDamage).toEqual(Array(strength).fill('SPAM'))
    expect(left.heldDamage).toEqual([])
    expect(game.executeNextStep().result).toMatchObject({ kind: 'ROBOT_LASERS' })
    expect(left.heldDamage).toEqual(['SPAM'])
    expect(right.damageCounts.discardPile).toBe(strength)
  })

  it('finishes environment steps before advancing each register across two rounds', () => {
    const { game, players, cards } = createGame()
    for (let roundNumber = 1; roundNumber <= 2; roundNumber++) {
      if (roundNumber > 1) {
        for (const player of players) game.submitProgram(player.id, cards.map((card) => card.id))._unsafeUnwrap()
      }
      for (let registerIndex = 0; registerIndex < 5; registerIndex++) {
        for (const player of players) {
          const step = game.executeNextStep()
          expect(step.type).toBe('robot')
          if (step.type !== 'robot') throw new Error('Expected robot action')
          expect(step.result.action.robotId).toBe(player.robot.id)
          expect(step.result.registerIndex).toBe(registerIndex)
          expect(game.currentRegister).toBe(registerIndex)
        }
        expect(game.lastActivePhase).toBe('activation')
        expect(players[0].registers.slots.every((card) => card !== null)).toBe(true)
        expect(game.hasPendingEnvironment).toBe(true)
        if (roundNumber === 1 && registerIndex === 0) expect(players[0].lastCheckpoint).toBe(0)
        for (let pass = 0; pass < 3; pass++) {
          expect(game.executeNextStep()).toEqual({
            type: 'environment', result: { kind: 'CONVEYORS', robots: [], reboots: [], roundConcluded: false, declaredWinner: null },
          })
          expect(game.currentRegister).toBe(registerIndex)
        }
        expect(game.executeNextStep()).toEqual({
          type: 'environment', result: {
            kind: 'GEARS', roundConcluded: false, declaredWinner: null,
            robots: [],
          },
        })
        expect(game.currentRegister).toBe(registerIndex)
        expect(game.lastActivePhase).toBe('activation')
        expect(players[0].registers.slots.every((card) => card !== null)).toBe(true)
        expect(game.hasPendingEnvironment).toBe(true)
        expect(game.executeNextStep().result).toMatchObject({ kind: 'ROBOT_LASERS' })
        expect(game.executeNextStep()).toEqual({
          type: 'environment', result: {
            kind: 'CHECKPOINTS', roundConcluded: registerIndex === 4, declaredWinner: null,
            checkpointProgress: roundNumber === 1 && registerIndex === 0
              ? [{ playerId: players[0].id, lastCheckpoint: 1 }] : [],
          },
        })
        expect(game.currentRegister).toBe((registerIndex + 1) % 5)
      }
      expect(game.lastActivePhase).toBe('programming')
      expect(players.map((player) => player.registers.slots)).toEqual([
        [null, null, null, null, null], [null, null, null, null, null],
      ])
      expect(() => game.executeNextStep()).toThrow()
    }
  })

  it.each(['ROBOTS', 'ENVIRONMENT'] as const)('preserves the %s stage across pause and resume', (stage) => {
    const { game, players } = createGame()
    if (stage === 'ENVIRONMENT') for (const _player of players) game.executeNextStep()
    const before = game.hasPendingEnvironment
    game.pause()
    expect(() => game.executeNextStep()).toThrow()
    expect(game.hasPendingEnvironment).toBe(before)
    expect(players[0].lastCheckpoint).toBe(0)
    game.resume()
    expect(game.executeNextStep().type).toBe(stage === 'ROBOTS' ? 'robot' : 'environment')
  })

  it.each(['ROBOTS', 'ENVIRONMENT'] as const)('cannot execute an aborted %s step', (stage) => {
    const { game, players } = createGame()
    if (stage === 'ENVIRONMENT') for (const _player of players) game.executeNextStep()
    const before = game.hasPendingEnvironment
    game.abort()
    game.resume()
    expect(() => game.executeNextStep()).toThrow()
    expect(game.hasPendingEnvironment).toBe(before)
    expect(players[0].lastCheckpoint).toBe(0)
  })

  it('leaves environment effects pending when the last eligible robot leaves', () => {
    const { game, players } = createGame()
    game.executeNextStep()
    game.removePlayer(players[1].id)
    const pending = game.hasPendingEnvironment
    expect(game.hasPendingEnvironment).toBe(true)
    expect(game.currentRegister).toBe(0)
    expect(players[0].lastCheckpoint).toBe(0)
    game.removePlayer(players[1].id)
    expect(game.hasPendingEnvironment).toBe(pending)
    game.executeNextStep()
    expect(game.currentRegister).toBe(0)
    resolveEnvironment(game)
    expect(players[0].lastCheckpoint).toBe(1)
    expect(game.currentRegister).toBe(1)
  })

  it('keeps the environment pending when an activated player leaves', () => {
    const { game, players } = createGame()
    game.executeNextStep()
    game.executeNextStep()
    const before = game.hasPendingEnvironment
    game.removePlayer(players[1].id)
    expect(game.hasPendingEnvironment).toBe(before)
    expect(players[0].lastCheckpoint).toBe(0)
    game.executeNextStep()
    expect(players[0].lastCheckpoint).toBe(0)
    resolveEnvironment(game)
    expect(players[0].lastCheckpoint).toBe(1)
  })

  it.each(['ROBOTS', 'ENVIRONMENT'] as const)('cancels pending %s work when the last member leaves', (stage) => {
    const { game, players } = createGame(1)
    if (stage === 'ENVIRONMENT') game.executeNextStep()
    game.removePlayer(players[0].id)
    expect(game.lastActivePhase).toBe('programming')
    expect(players[0].lastCheckpoint).toBe(0)
    expect(() => game.executeNextStep()).toThrow()
  })
})
