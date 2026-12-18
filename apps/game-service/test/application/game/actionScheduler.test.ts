import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { Card, ConveyorTile, Deck, Direction, EmptyTile, EnergyTile, GearTile, NO_PROGRESS } from '@/domain/game/index'
import { createActionScheduler, type ActionScheduler } from '@/application/game/actionScheduler'
import type { SessionEvent } from '@/application/events'
import { Integer } from '@/numbers'
import { createTestBoard, createTestGame, createTestPlayerSnapshot } from '../../fixtures.ts'
import { completeUpgrade } from '../../activationTestHelper.ts'

describe('activation scheduler', () => {
  let scheduler: ActionScheduler
  let onRoundConcluded: Mock<() => void>
  let onAborted: Mock<() => void>

  beforeEach(() => vi.useFakeTimers({ toFake: ['setImmediate', 'clearImmediate'] }))
  afterEach(() => {
    scheduler.stop()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  function createGame(start: 'checkpoint' | 'gear' | 'conveyor' | 'energy' = 'checkpoint') {
    const middle = start === 'conveyor'
      ? [new ConveyorTile(2, 'straight', Direction.EAST), new ConveyorTile(2, 'straight', Direction.EAST, [], 1), new EmptyTile()]
      : start === 'energy'
        ? [new EnergyTile(), new EmptyTile([], 1), new EmptyTile()]
        : [new GearTile('CLOCKWISE'), new EmptyTile([], 1), new EmptyTile()]
    const board = createTestBoard([
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
      middle,
      [new EmptyTile(), new EmptyTile([], 2), new EmptyTile()],
    ], { x: Integer(0), y: Integer(0), angle: 0 }, { x: Integer(2), y: Integer(0) })
    const cards = Array.from({ length: 5 }, (_, index) => new Card(`card-${index}`, 'TURN_LEFT'))
    const position = { x: Integer(start === 'checkpoint' ? 1 : 0), y: Integer(1) }
    const game = createTestGame({
      board,
      players: [createTestPlayerSnapshot(position, { id: 'player', direction: Direction.NORTH, deck: new Deck(cards) })],
    })
    const player = game.players[0]!
    game.submitProgram(player.id, cards.map((card) => card.id))._unsafeUnwrap()
    const published: SessionEvent[] = []
    onRoundConcluded = vi.fn()
    onAborted = vi.fn()
    scheduler = createActionScheduler({ publish: (event) => published.push(event), game, onWinnerDeclared: vi.fn(),
      onRoundConcluded, onAborted, onProgrammingStarted: vi.fn(), onStop: vi.fn() })
    const events = () => published
    const environmentChanges = () => published.flatMap((event) => event.kind === 'environmentResolved' ? [event.changes] : [])
    return { game, board, player, events, environmentChanges }
  }

  it('rechecks pause inside queued callbacks and resumes without duplicate steps or hands', () => {
    const { game, player, events, environmentChanges } = createGame()
    scheduler.scheduleNextAction()
    scheduler.scheduleNextAction()
    game.pause()
    vi.runAllTimers()
    expect(events()).toEqual([])
    expect(game.hasPendingEnvironment).toBe(false)

    game.resume()
    scheduler.scheduleNextAction()
    scheduler.scheduleNextAction()
    vi.advanceTimersToNextTimer()
    expect(events().map((event) => event.kind)).toEqual(['robotActed'])
    expect(game.hasPendingEnvironment).toBe(true)
    game.pause()
    vi.runAllTimers()
    expect(player.lastCheckpoint).toBe(0)
    expect(events()).toHaveLength(1)

    game.resume()
    scheduler.scheduleNextAction()
    scheduler.scheduleNextAction()
    vi.runAllTimers()
    expect(events().map((event) => event.kind)).toEqual([
      'robotActed', 'environmentResolved',
      ...Array.from({ length: 4 }, () => 'robotActed'), 'upgradeStarted', 'upgradeShopChanged',
    ])
    expect(environmentChanges().map(({ kind }) => kind)).toEqual(['CHECKPOINTS'])
    expect(game.lastActivePhase).toBe('upgrade')
    scheduler.announceProgress(completeUpgrade(game))
    expect(events().at(-1)?.kind).toBe('handsDealt')
    scheduler.scheduleNextAction()
    scheduler.announceProgress(NO_PROGRESS)
    vi.runAllTimers()
    expect(events()).toHaveLength(9)
  })

  it('broadcasts gear changes before the next action and deals after the last register', () => {
    const { game, player, events, environmentChanges } = createGame('gear')
    scheduler.scheduleNextAction()
    vi.runAllTimers()
    expect(events().map(({ kind }) => kind)).toEqual([
      ...Array.from({ length: 5 }, () => ['robotActed', 'environmentResolved']).flat(),
      'upgradeStarted', 'upgradeShopChanged',
    ])
    expect(environmentChanges().map(({ kind }) => kind)).toEqual(Array.from({ length: 5 }, () => 'GEARS'))
    expect(player.robot.direction).toBe(Direction.NORTH)
    expect(game.lastActivePhase).toBe('upgrade')
    expect(onRoundConcluded).not.toHaveBeenCalled()
    scheduler.announceProgress(completeUpgrade(game))
    expect(events().at(-1)?.kind).toBe('handsDealt')
    expect(game.lastActivePhase).toBe('programming')
    expect(onRoundConcluded).toHaveBeenCalledTimes(1)
  })

  it('records the round with dealt hands once the upgrade phase ends', () => {
    const { game, events } = createGame('gear')
    const recordedHands: number[] = []
    onRoundConcluded.mockImplementation(() => recordedHands.push(game.snapshot.players[0]!.hand.length))
    scheduler.scheduleNextAction()
    vi.runAllTimers()
    expect(events().slice(-2).map(({ kind }) => kind)).toEqual(['upgradeStarted', 'upgradeShopChanged'])
    expect(recordedHands).toEqual([])

    scheduler.announceProgress(completeUpgrade(game))
    expect(recordedHands).toEqual([game.players[0].hand.length])
    expect(recordedHands[0]).toBeGreaterThan(0)
  })

  it('does not announce an upgrade phase when the last player leaves as the round ends', () => {
    const { game, player, events } = createGame('gear')
    const progress = game.removePlayer(player.id)
    expect(progress.roundConcluded).toBe(false)
    scheduler.announceProgress(progress)
    expect(events().map(({ kind }) => kind)).not.toContain('upgradeStarted')
    expect(game.abandoned).toBe(true)
  })

  it('broadcasts energy only in the registers where a robot takes a cube', () => {
    const { player, environmentChanges } = createGame('energy')
    scheduler.scheduleNextAction()
    vi.runAllTimers()

    // The tile's cube in register 1, a bank cube in register 5, nothing in between.
    expect(environmentChanges()).toMatchObject([['TILE', 6], ['BANK', 7]].map(([source, energy]) => ({
      kind: 'ENERGY',
      energyCollected: [{ playerId: player.id, position: { x: 0, y: 1 }, source, energy }],
    })))
    expect(player.energy).toBe(7)
  })

  it('broadcasts each blue move before the next action and omits empty conveyor passes', () => {
    const { player, events, environmentChanges } = createGame('conveyor')
    scheduler.scheduleNextAction()
    vi.runAllTimers()
    expect(events().slice(0, 4).map(({ kind }) => kind)).toEqual([
      'robotActed', 'environmentResolved', 'environmentResolved', 'robotActed',
    ])
    expect(environmentChanges()).toMatchObject([1, 2].map((x) => ({
      kind: 'CONVEYORS', reboots: [],
      robots: [{ robotId: player.robot.id, position: { x, y: 1 }, direction: Direction.WEST }],
    })))
  })

  it.each(['abort', 'stop'] as const)('does not execute an already queued callback after %s', (action) => {
    const { game, events } = createGame()
    scheduler.scheduleNextAction()
    if (action === 'abort') game.abort()
    else scheduler.stop()
    vi.runAllTimers()
    expect(events()).toEqual([])
  })

  it('reports an environment failure without publishing a result or dealing hands', () => {
    const { game, board, events } = createGame()
    scheduler.scheduleNextAction()
    vi.advanceTimersToNextTimer()
    const before = game.hasPendingEnvironment
    vi.spyOn(board, 'getTile').mockImplementationOnce(() => { throw new Error('Environment failed') })
    vi.runAllTimers()
    expect(onAborted).toHaveBeenCalledOnce()
    expect(game.hasPendingEnvironment).toBe(before)
    expect(events().map((event) => event.kind)).toEqual(['robotActed'])
    game.resume()
    scheduler.scheduleNextAction()
    vi.runAllTimers()
    expect(events()).toHaveLength(1)
  })

  it('cancels queued environment work when the last member leaves', () => {
    const { game, player, events } = createGame()
    scheduler.scheduleNextAction()
    vi.advanceTimersToNextTimer()
    expect(game.hasPendingEnvironment).toBe(true)
    game.removePlayer(player.id)
    vi.runAllTimers()
    expect(events().map((event) => event.kind)).toEqual(['robotActed'])
    expect(player.lastCheckpoint).toBe(0)
  })
})
