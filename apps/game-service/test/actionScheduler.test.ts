import { createServer } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { Card, ConveyorTile, Deck, Direction, EmptyTile, EnergySpaceTile, GearTile, NO_PROGRESS } from '@/domain/game/index'
import { createActionScheduler, type ActionScheduler } from '@/transport/socketio/gameSession/actionScheduler'
import { createGameSocketServer, type GameSocketServer } from '@/transport/socketio/gameServer'
import { createSessionStore } from '@/auth/sessionStore'
import { Integer } from '@/numbers'
import { createTestBoard, createTestGame, createTestPlayer, createTestRobot, instructionsOf } from './fixtures.ts'
import { completeUpgrade } from './activationTestHelper.ts'
import { createFakeGameRepository } from './repositoryTestHelper.ts'
import { fakeColorRepository } from './colorRepositoryTestHelper.ts'
import { fakeRobotRepository } from './robotRepositoryTestHelper.ts'
import { createFakeMapCatalog } from './mapCatalogTestHelper.ts'

describe('activation scheduler', () => {
  let io: GameSocketServer
  let scheduler: ActionScheduler
  let onRoundConcluded: Mock<() => void>

  beforeEach(() => vi.useFakeTimers({ toFake: ['setImmediate', 'clearImmediate'] }))
  afterEach(() => {
    scheduler.stop()
    void io.close()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  function createGame(start: 'checkpoint' | 'gear' | 'conveyor' | 'energy' = 'checkpoint') {
    const middle = start === 'conveyor'
      ? [new ConveyorTile(2, 'straight', Direction.EAST), new ConveyorTile(2, 'straight', Direction.EAST, [], 1), new EmptyTile()]
      : start === 'energy'
        ? [new EnergySpaceTile(), new EmptyTile([], 1), new EmptyTile()]
        : [new GearTile('CLOCKWISE'), new EmptyTile([], 1), new EmptyTile()]
    const board = createTestBoard([
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
      middle,
      [new EmptyTile(), new EmptyTile([], 2), new EmptyTile()],
    ], { x: Integer(0), y: Integer(0), angle: 0 }, { x: Integer(2), y: Integer(0) })
    const cards = Array.from({ length: 5 }, (_, index) => new Card(`card-${index}`, 'TURN_LEFT'))
    const robot = createTestRobot({ direction: Direction.NORTH })
    const player = createTestPlayer({ id: 'player', robot, deck: new Deck(cards) })
    const position = { x: Integer(start === 'checkpoint' ? 1 : 0), y: Integer(1) }
    const game = createTestGame({ board, players: [{ player, position }], deck: instructionsOf(cards) })
    game.submitProgram(player.id, cards.map((card) => card.id))._unsafeUnwrap()
    io = createGameSocketServer(
      createServer(),
      createSessionStore({ oidcClient: { refreshToken: vi.fn() }, refreshBufferSeconds: 0 }),
      createFakeGameRepository(),
      createFakeMapCatalog(),
      fakeColorRepository(), fakeRobotRepository(),
    )
    const broadcast = vi.spyOn(io.of('/').adapter, 'broadcast')
    onRoundConcluded = vi.fn()
    scheduler = createActionScheduler({ io, game, publicRoom: 'public', playerRoom: (id) => `private:${id}`, onWinnerDeclared: vi.fn(),
      onRoundConcluded, onAborted: vi.fn(), onProgrammingStarted: vi.fn(), onStop: vi.fn() })
    const events = () => broadcast.mock.calls.map(([packet, options]) => ({
      name: packet.data[0], payload: packet.data[1], rooms: [...options.rooms],
    }))
    return { game, board, player, events }
  }

  it('rechecks pause inside queued callbacks and resumes without duplicate steps or hands', () => {
    const { game, player, events } = createGame()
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
    expect(events().map((event) => event.name)).toEqual(['robot.actionResolved'])
    expect(game.hasPendingEnvironment).toBe(true)
    game.pause()
    vi.runAllTimers()
    expect(player.lastCheckpoint).toBe(0)
    expect(events()).toHaveLength(1)

    game.resume()
    scheduler.scheduleNextAction()
    scheduler.scheduleNextAction()
    vi.runAllTimers()
    expect(events().map((event) => event.name)).toEqual([
      'robot.actionResolved', 'environment.stepResolved',
      ...Array.from({ length: 4 }, () => 'robot.actionResolved'), 'upgrade.started', 'upgrade.shopChanged',
    ])
    expect(events().filter((event) => event.name === 'environment.stepResolved').map((event) => event.payload.kind))
      .toEqual(['CHECKPOINTS'])
    expect(events().at(-1)?.rooms).toEqual(['public'])
    expect(game.lastActivePhase).toBe('upgrade')
    scheduler.announceProgress(completeUpgrade(game))
    expect(events().at(-1)?.name).toBe('cards.dealt')
    expect(events().at(-1)?.rooms).toEqual(['private:player'])
    scheduler.scheduleNextAction()
    scheduler.announceProgress(NO_PROGRESS)
    vi.runAllTimers()
    expect(events()).toHaveLength(9)
  })

  it('broadcasts gear changes before the next action and deals after the last register', () => {
    const { game, player, events } = createGame('gear')
    scheduler.scheduleNextAction()
    vi.runAllTimers()
    expect(events().map(({ name }) => name)).toEqual([
      ...Array.from({ length: 5 }, () => ['robot.actionResolved', 'environment.stepResolved']).flat(),
      'upgrade.started', 'upgrade.shopChanged',
    ])
    expect(events().filter(({ name }) => name === 'environment.stepResolved').map(({ payload }) => payload.kind))
      .toEqual(Array.from({ length: 5 }, () => 'GEARS'))
    expect(player.robot.direction).toBe(Direction.NORTH)
    expect(game.lastActivePhase).toBe('upgrade')
    expect(onRoundConcluded).not.toHaveBeenCalled()
    scheduler.announceProgress(completeUpgrade(game))
    expect(events().at(-1)?.name).toBe('cards.dealt')
    expect(game.lastActivePhase).toBe('programming')
    expect(onRoundConcluded).toHaveBeenCalledTimes(1)
  })

  it('records the round with dealt hands once the upgrade phase ends', () => {
    const { game, events } = createGame('gear')
    const recordedHands: number[] = []
    onRoundConcluded.mockImplementation(() => recordedHands.push(game.snapshot.players[0].hand.length))
    scheduler.scheduleNextAction()
    vi.runAllTimers()
    expect(events().map(({ name }) => name).slice(-2)).toEqual(['upgrade.started', 'upgrade.shopChanged'])
    expect(recordedHands).toEqual([])

    scheduler.announceProgress(completeUpgrade(game))
    expect(recordedHands).toEqual([game.players[0].hand.length])
    expect(recordedHands[0]).toBeGreaterThan(0)
  })

  it('does not announce an upgrade phase when the last player leaves as the round ends', () => {
    const { game, player, events } = createGame('gear')
    const progress = game.removePlayer(player.id)
    expect(progress.roundConcluded).toBe(true)
    scheduler.announceProgress(progress)
    expect(events().map(({ name }) => name)).not.toContain('upgrade.started')
    expect(game.lastActivePhase).toBe('programming')
  })

  it('broadcasts energy only in the registers where a robot takes a cube', () => {
    const { game, player, events } = createGame('energy')
    scheduler.scheduleNextAction()
    vi.runAllTimers()

    // The space's cube in register 1, a bank cube in register 5, nothing in between.
    expect(events().filter(({ name }) => name === 'environment.stepResolved').map(({ payload }) => payload))
      .toEqual([['SPACE', 1], ['BANK', 2]].map(([source, energy]) => ({
        gameId: game.id, kind: 'ENERGY',
        energyCollected: [{ playerId: player.id, position: { x: 0, y: 1 }, source, energy }],
      })))
    expect(player.energy).toBe(2)
  })

  it('broadcasts each blue move before the next action and omits empty conveyor passes', () => {
    const { game, player, events } = createGame('conveyor')
    scheduler.scheduleNextAction()
    vi.runAllTimers()
    expect(events().slice(0, 4).map(({ name }) => name)).toEqual([
      'robot.actionResolved', 'environment.stepResolved', 'environment.stepResolved', 'robot.actionResolved',
    ])
    expect(events().filter(({ name }) => name === 'environment.stepResolved').map(({ payload }) => payload))
      .toEqual([1, 2].map((x) => ({
        gameId: game.id, kind: 'CONVEYORS', reboots: [],
        robots: [{ robotId: player.robot.id, position: { coordinate: { x, y: 1 }, orientation: 'WEST' } }],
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

  it('aborts on an environment failure without publishing a result or dealing hands', () => {
    const { game, board, events } = createGame()
    scheduler.scheduleNextAction()
    vi.advanceTimersToNextTimer()
    const before = game.hasPendingEnvironment
    vi.spyOn(board, 'getTile').mockImplementationOnce(() => { throw new Error('Environment failed') })
    vi.runAllTimers()
    expect(game.aborted).toBe(true)
    expect(game.hasPendingEnvironment).toBe(before)
    expect(events().map((event) => event.name)).toEqual(['robot.actionResolved', 'game.aborted'])
    game.resume()
    scheduler.scheduleNextAction()
    vi.runAllTimers()
    expect(events()).toHaveLength(2)
  })

  it('cancels queued environment work when the last member leaves', () => {
    const { game, player, events } = createGame()
    scheduler.scheduleNextAction()
    vi.advanceTimersToNextTimer()
    expect(game.hasPendingEnvironment).toBe(true)
    game.removePlayer(player.id)
    vi.runAllTimers()
    expect(events().map((event) => event.name)).toEqual(['robot.actionResolved'])
    expect(player.lastCheckpoint).toBe(0)
  })
})
