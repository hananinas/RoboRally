import { completeUpgrade, playRobotAction, resolveRobotAction } from '../../activationTestHelper.ts'
import { describe, expect, it } from 'vitest'
import { Card, Direction, EmptyTile, PitTile, type Position, type Tile } from '@/domain/game/index'
import { Deck } from '@/domain/game/Deck'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlayerSnapshot, programLeadingWith } from '../../fixtures.ts'

function createGame(options: {
  pitWalls?: readonly Direction[]
  startWalls?: readonly Direction[]
  direction?: Direction
  start?: Position
  others?: number
} = {}) {
  const {
    pitWalls = [], startWalls = [], direction = Direction.NORTH, start = { x: Integer(0), y: Integer(1) },
    others = 0,
  } = options
  const tiles: Tile[][] = createEmptyTileGrid(5, 3)
  tiles[1][0] = new EmptyTile(startWalls)
  tiles[1][1] = new PitTile(pitWalls)
  tiles[0][4] = new EmptyTile([], 1)
  tiles[2][0] = new EmptyTile([], 2)
  tiles[0][2] = new EmptyTile([], 3)
  const board = createTestBoard(tiles, { x: Integer(4), y: Integer(1), angle: Math.PI / 2 },
    { x: Integer(3), y: Integer(2), clearanceDirection: Direction.SOUTH }, [{ x: Integer(2), y: Integer(1) }])
  const pit = { x: Integer(1), y: Integer(1) }
  const reboot = { x: Integer(3), y: Integer(2) }
  const program = [
    new Card('left', 'TURN_LEFT'),
    new Card('right', 'TURN_RIGHT'),
    new Card('uturn', 'U_TURN'),
    new Card('move', 'MOVE_3'),
    new Card('back', 'BACK_UP'),
  ]
  const placement = createTestPlayerSnapshot(start, { direction, deck: new Deck(program) })
  const extras = Array.from({ length: others }, () => createTestPlayerSnapshot({ x: Integer(2), y: Integer(1) }))
  const game = createTestGame({ board, players: [placement, ...extras] })
  const player = game.players[0]!
  return { robot: player.robot, player, program, game, start, pit, reboot, others: game.players.slice(1) }
}

describe('shared gameplay movement', () => {
  it('continues across ordinary tiles when movement has no terminal entry effect', () => {
    const { robot, player, program, game } = createGame({ direction: Direction.EAST, start: { x: Integer(0), y: Integer(0) } })
    game.submitProgram(player.id, programLeadingWith(program, 'MOVE_3').map((card) => card.id))._unsafeUnwrap()

    const result = playRobotAction(game)

    expect(result.action.position).toEqual({ x: Integer(3), y: Integer(0) })
    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(3), y: Integer(0) })
    expect(robot.direction).toBe(Direction.EAST)
  })

  it('keeps successful steps when a multi-step move reaches the antenna', () => {
    const destination = { x: Integer(3), y: Integer(1) }
    const { robot, player, program, game } = createGame({ direction: Direction.EAST, start: { x: Integer(2), y: Integer(1) } })
    game.submitProgram(player.id, programLeadingWith(program, 'MOVE_3').map((card) => card.id))._unsafeUnwrap()

    const result = playRobotAction(game)

    expect(result.action.position).toEqual(destination)
    expect(game.getRobotPosition(robot.id)).toEqual(destination)
  })

  it.each([
    { wall: 'source', pitWalls: [], startWalls: [Direction.EAST] },
    { wall: 'destination', pitWalls: [Direction.WEST], startWalls: [] },
  ])('does not resolve pit entry when a $wall wall blocks movement', ({ pitWalls, startWalls }) => {
    const { robot, player, program, game, start } = createGame({ pitWalls, startWalls, direction: Direction.EAST })
    game.submitProgram(player.id, programLeadingWith(program, 'MOVE_3').map((card) => card.id))._unsafeUnwrap()

    const result = playRobotAction(game)

    expect(result.action.position).toEqual(start)
    expect(game.getRobotPosition(robot.id)).toEqual(start)
  })

  it('uses the nearest safe tile and deterministic tie order when the reboot tile is occupied', () => {
    const { robot, player, program, game, reboot, others } = createGame({ direction: Direction.EAST, others: 1 })
    const earlier = others[0]!
    earlier.robot.turn(1) // NORTH -> WEST, also facing the pit
    const fallback = { x: Integer(3), y: Integer(1) }
    game.submitProgram(player.id, programLeadingWith(program, 'MOVE_3').map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(earlier.id, programLeadingWith(earlier.hand, 'MOVE_3').map((card) => card.id))._unsafeUnwrap()

    // (2,1) is nearer the antenna than (0,1), so that robot falls first and claims the
    // reboot tile, leaving the second faller the nearest free tile instead.
    resolveRobotAction(game)
    resolveRobotAction(game)

    expect(game.getRobotPosition(earlier.robot.id)).toEqual(reboot)
    expect(game.getRobotPosition(robot.id)).toEqual(fallback)
    expect(robot.direction).toBe(Direction.EAST)
  })

  it.each([
    { checkpoint: 1, destination: { x: Integer(4), y: Integer(0) }, initialProgress: 0 },
    { checkpoint: 2, destination: { x: Integer(0), y: Integer(2) }, initialProgress: 1 },
  ])('defers checkpoint $checkpoint until the register completes', ({ destination, initialProgress }) => {
    const { robot, player, program, game } = createGame({ start: destination })
    if (initialProgress > 0) player.completeCheckpoint(initialProgress)

    expect(game.getRobotPosition(robot.id)).toEqual(destination)
    expect(player.lastCheckpoint).toBe(initialProgress)
    expect(game.currentRegister).toBe(0)
    expect(game.lastActivePhase).toBe('programming')

    game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()
    expect(player.lastCheckpoint).toBe(initialProgress)
    const { registerIndex, action } = resolveRobotAction(game)
    expect(registerIndex).toBe(0)
    expect(action.card.instruction).toBe('TURN_LEFT')
    expect(action.position).toEqual(destination)
    expect(player.lastCheckpoint).toBe(initialProgress + 1)
    expect(game.currentRegister).toBe(1)
  })

  it('preserves an accepted program while waiting for another player to submit', () => {
    const { robot, player, program, game, start, others } = createGame({ others: 1 })
    const other = others[0]!
    game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()

    expect(game.getRobotPosition(robot.id)).toEqual(start)
    expect(player.registers.slots).toEqual(program)
    expect(player.hand).toEqual([])
    expect(robot.direction).toBe(Direction.NORTH)
    expect(player.lastCheckpoint).toBe(0)
    expect(game.hasSubmittedProgram(player.id)).toBe(true)
    expect(game.hasSubmittedProgram(other.id)).toBe(false)
    expect(game.lastActivePhase).toBe('programming')
    expect(game.currentRegister).toBe(0)
  })

  it('never executes a pushed robot\'s pending cards after it reboots mid-register', () => {
    const tiles = [[new EmptyTile(), new EmptyTile(), new EmptyTile(), new PitTile(), new EmptyTile()]]
    const reboot = { x: Integer(4), y: Integer(0) }
    const board = createTestBoard(tiles, { x: Integer(0), y: Integer(0), angle: 0 }, reboot)
    const moverProgram = [
      new Card('mover-0', 'MOVE_1'),
      new Card('mover-1', 'TURN_LEFT'),
      new Card('mover-2', 'TURN_RIGHT'),
      new Card('mover-3', 'U_TURN'),
      new Card('mover-4', 'TURN_LEFT'),
    ]
    const bystanderProgram = [
      new Card('bystander-0', 'TURN_LEFT'),
      new Card('bystander-1', 'TURN_RIGHT'),
      new Card('bystander-2', 'U_TURN'),
      new Card('bystander-3', 'TURN_LEFT'),
      new Card('bystander-4', 'TURN_RIGHT'),
    ]
    const moverPlacement = createTestPlayerSnapshot({ x: Integer(1), y: Integer(0) }, { direction: Direction.EAST, deck: new Deck(moverProgram) })
    const bystanderPlacement = createTestPlayerSnapshot({ x: Integer(2), y: Integer(0) }, { direction: Direction.EAST, deck: new Deck(bystanderProgram) })
    const game = createTestGame({ board, players: [moverPlacement, bystanderPlacement] })
    const mover = game.players[0]!
    const bystander = game.players[1]!
    game.submitProgram(mover.id, moverProgram.map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(bystander.id, bystanderProgram.map((card) => card.id))._unsafeUnwrap()

    const pushResult = resolveRobotAction(game)
    expect(pushResult.pushedRobots).toEqual([{ robotId: bystander.robot.id, position: reboot, direction: Direction.EAST }])
    expect(pushResult.reboots).toEqual([{ robotId: bystander.robot.id, fellAt: { x: 3, y: 0 }, landedAt: reboot, direction: Direction.EAST }])
    expect(game.getRobotPosition(bystander.robot.id)).toEqual(reboot)
    expect(bystander.registers.slots).toEqual([null, null, null, null, null])
    expect(game.currentRegister).toBe(1)

    // The rebooted robot is out of the priority order, so only the mover resolves the rest of the round.
    const remaining = Array.from({ length: 4 }, () => resolveRobotAction(game))
    expect(remaining.map(({ registerIndex, action }) => [registerIndex, action.robotId, action.card]))
      .toEqual([1, 2, 3, 4].map((registerIndex) => [registerIndex, mover.robot.id, moverProgram[registerIndex]]))
    expect(remaining.map(({ roundConcluded }) => roundConcluded)).toEqual([false, false, false, true])
    expect(game.getRobotPosition(bystander.robot.id)).toEqual(reboot)
    expect(bystander.robot.direction).toBe(Direction.EAST)
    expect(game.lastActivePhase).toBe('upgrade')
    completeUpgrade(game)
    expect(bystander.hand).toEqual(expect.arrayContaining(bystanderProgram))
  })
})
