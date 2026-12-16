import { describe, expect, it } from 'vitest'
import { Card, Deck, Direction, EmptyTile, LaserTile, type Tile } from '@/domain/game/index'
import { isObservable, type AppliedEnvironmentChanges } from '@/domain/game/activation'
import { Integer } from '@/numbers'
import { completeUpgrade, resolveEnvironment } from '../../activationTestHelper.ts'
import { createTestBoard, createTestGame, createTestPlayerSnapshot } from '../../fixtures.ts'

function createGame(count = 2, lasers = false) {
  const tiles: Tile[][] = Array.from({ length: 3 }, () => Array.from({ length: 5 }, () => new EmptyTile()))
  tiles[1][1] = new EmptyTile([], 1)
  tiles[2][2] = new EmptyTile([], 2)
  if (lasers) tiles[2][4] = new LaserTile(Direction.WEST, 3)
  const board = createTestBoard(tiles, { x: Integer(0), y: Integer(0), angle: 0 }, { x: Integer(0), y: Integer(2) }, [{ x: Integer(3), y: Integer(1) }])
  const cards = Array.from({ length: 5 }, (_, index) => new Card(`card-${index}`, 'TURN_LEFT'))
  const placements = Array.from({ length: count }, (_, index) =>
    createTestPlayerSnapshot({ x: Integer(index + 1), y: Integer(1) }, { direction: Direction.NORTH, deck: new Deck(cards) }))
  const game = createTestGame({ board, players: placements })
  const players = game.players
  for (const player of players) game.submitProgram(player.id, cards.map((card) => card.id))._unsafeUnwrap()
  return { game, players, cards }
}

describe('environment execution', () => {
  it('runs robot lasers after gears and any board lasers, before checkpoints', () => {
    const kinds = (lasers: boolean) => {
      const { game, players } = createGame(2, lasers)
      for (const _player of players) game.executeNextStep()
      const steps: string[] = []
      while (game.hasPendingEnvironment) {
        const step = game.executeNextStep()
        if (step.type === 'environment') steps.push(step.result.kind)
      }
      return steps
    }

    const conveyors = ['CONVEYORS', 'CONVEYORS', 'CONVEYORS']
    expect(kinds(true)).toEqual([...conveyors, 'GEARS', 'LASERS', 'ROBOT_LASERS', 'ENERGY', 'CHECKPOINTS'])
    expect(kinds(false)).toEqual([...conveyors, 'GEARS', 'ROBOT_LASERS', 'ENERGY', 'CHECKPOINTS'])
  })

  it('reports each laser beam with where it ends', () => {
    const { game, players } = createGame(2, true)
    for (const _player of players) game.executeNextStep()
    for (let step = 0; step < 4; step++) game.executeNextStep()
    expect(game.executeNextStep()).toEqual({
      type: 'environment',
      result: {
        kind: 'LASERS', roundConcluded: false, declaredWinner: null, programmingStarted: false,
        beams: [{
          origin: { x: 4, y: 2 }, direction: Direction.WEST, strength: 3,
          cells: 4, end: 'EDGE',
        }],
      },
    })
  })

  it.each([1, 2, 3] as const)('awards %i SPAM for a board laser hit to the nearest robot only', (strength) => {
    const board = createTestBoard([
      [new LaserTile(Direction.EAST, strength), new EmptyTile(), new EmptyTile()],
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], { x: Integer(0), y: Integer(1), angle: 0 }, { x: Integer(1), y: Integer(1) })
    const cards = Array.from({ length: 5 }, (_, index) => new Card(`card-${index}`, 'TURN_LEFT'))
    const game = createTestGame({
      board,
      players: [1, 2].map((x) => createTestPlayerSnapshot({ x: Integer(x), y: Integer(0) }, {
        direction: Direction.EAST, deck: new Deck(cards),
      })),
    })
    for (const player of game.players) {
      game.submitProgram(player.id, cards.map(({ id }) => id))._unsafeUnwrap()
    }
    for (const _player of game.players) game.executeNextStep()
    resolveEnvironment(game)
    expect(game.players.map(({ damageCounts }) => damageCounts)).toEqual([
      { drawPile: 0, discardPile: strength },
      { drawPile: 0, discardPile: 0 },
    ])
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
            type: 'environment', result: {
              kind: 'CONVEYORS', robots: [], reboots: [], roundConcluded: false, declaredWinner: null, programmingStarted: false,
            },
          })
          expect(game.currentRegister).toBe(registerIndex)
        }
        expect(game.executeNextStep()).toEqual({
          type: 'environment', result: {
            kind: 'GEARS', roundConcluded: false, declaredWinner: null, programmingStarted: false,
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
            kind: 'ENERGY', energyCollected: [], roundConcluded: false, declaredWinner: null, programmingStarted: false,
          },
        })
        expect(game.executeNextStep()).toEqual({
          type: 'environment', result: {
            kind: 'CHECKPOINTS', roundConcluded: registerIndex === 4, declaredWinner: null, programmingStarted: false,
            checkpointProgress: roundNumber === 1 && registerIndex === 0
              ? [{ playerId: players[0].id, lastCheckpoint: 1 }] : [],
          },
        })
        expect(game.currentRegister).toBe((registerIndex + 1) % 5)
      }
      expect(game.lastActivePhase).toBe('upgrade')
      completeUpgrade(game)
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
    expect(game.abandoned).toBe(true)
    expect(players[0].lastCheckpoint).toBe(0)
    expect(() => game.executeNextStep()).toThrow()
  })
})

describe('observable environment changes', () => {
  const position = { x: Integer(0), y: Integer(0) }
  const robot = { robotId: 'robot-1', position, direction: Direction.NORTH }
  const beam = { origin: position, direction: Direction.NORTH, strength: 1, cells: 2, end: 'EDGE' } as const

  it.each<[string, AppliedEnvironmentChanges]>([
    ['conveyors that moved nobody', { kind: 'CONVEYORS', robots: [], reboots: [] }],
    ['gears that turned nobody', { kind: 'GEARS', robots: [] }],
    ['energy nobody collected', { kind: 'ENERGY', energyCollected: [] }],
    ['checkpoints nobody reached', { kind: 'CHECKPOINTS', checkpointProgress: [] }],
    ['board lasers that fired no beam', { kind: 'LASERS', beams: [] }],
    ['robot lasers that hit nobody', { kind: 'ROBOT_LASERS', beams: [] }],
  ])('suppresses %s', (_step, changes) => {
    expect(isObservable(changes)).toBe(false)
  })

  it.each<[string, AppliedEnvironmentChanges]>([
    ['conveyors that moved a robot', { kind: 'CONVEYORS', robots: [robot], reboots: [] }],
    ['gears that turned a robot', { kind: 'GEARS', robots: [robot] }],
    ['energy a robot collected', { kind: 'ENERGY', energyCollected: [{ playerId: 'player-1', position, source: 'TILE', energy: 1 }] }],
    ['a checkpoint a robot reached', { kind: 'CHECKPOINTS', checkpointProgress: [{ playerId: 'player-1', lastCheckpoint: 1 }] }],
    ['a board laser that fired', { kind: 'LASERS', beams: [beam] }],
    ['a robot laser that hit', { kind: 'ROBOT_LASERS', beams: [{ ...beam, end: 'ROBOT', robotId: 'robot-2' }] }],
  ])('announces %s', (_step, changes) => {
    expect(isObservable(changes)).toBe(true)
  })
})
