import { playRobotAction, resolveEnvironment, resolveRobotAction, submitRebootFacing } from '../../activationTestHelper.ts'
import { describe, expect, it } from 'vitest'
import type { Instruction } from '@robo-rally/game-events'
import { Card, Direction, EmptyTile, PitTile, type Antenna, type Position, type Tile } from '@/domain/game/index'
import { PUSH_LIMIT } from '@/domain/game/RobotPlacements'
import { Deck } from '@/domain/game/Deck'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlacement, instructionsOf, programLeadingWith } from '../../fixtures.ts'

function position(x: number, y = 3): Position {
  return { x: Integer(x), y: Integer(y) }
}

function grid(): Tile[][] {
  return createEmptyTileGrid(9, 7)
}

function createGame(
  starts = [position(1), position(2), position(3)],
  tiles = grid(),
  antenna: Antenna = { ...position(0, 0), angle: 0 },
  reboot = position(0, 5),
) {
  const board = createTestBoard(tiles, antenna, reboot)
  const directions = [Direction.EAST, Direction.NORTH, Direction.WEST, Direction.SOUTH]
  const instructions: Instruction[] = ['MOVE_1', 'MOVE_2', 'MOVE_3', 'BACK_UP', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN', 'REPEAT_ROUTINE']
  const cards = instructions.map((instruction) => new Card(instruction, instruction))
  const placements = starts.map((start, index) =>
    createTestPlacement(start, { direction: directions[index % directions.length], deck: new Deck(cards) }))
  const players = placements.map(({ player }) => player)
  const game = createTestGame({ board, players: placements, deck: instructionsOf(cards) })
  return { players, robots: players.map((player) => player.robot), cards, game, reboot }
}

describe('robot pushing', () => {
  it('captures final pushed positions after every step and reboot, independently of later movement', () => {
    const tiles = grid()
    tiles[3][8] = new PitTile()
    const { robots, players, cards, game, reboot } = createGame([position(5), position(6)], tiles)
    const program = programLeadingWith(cards, 'MOVE_2')
    for (const player of players) game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()

    // Step 1 pushes robots[1] to x=7, step 2 pushes it into the pit at x=8.
    const result = resolveRobotAction(game)
    const expected = [
      { robotId: robots[1].id, position: reboot, direction: Direction.NORTH },
    ]
    expect(result.pushedRobots).toEqual(expected)
    expect(game.registerViewsFor(players[0])[0]).toEqual({ kind: 'revealed', instruction: program[0].instruction })
    expect(game.registerViewsFor(players[1])).toEqual(Array.from({ length: 5 }, () => ({ kind: 'empty' })))
    playRobotAction(game)
    expect(result.pushedRobots).toEqual(expected)
  })

  it('limits a push to a single robot', () => {
    expect(PUSH_LIMIT).toBe(1)
  })

  it.each([
    { direction: Direction.NORTH, starts: [position(4, 4), position(4, 3)], ends: [position(4, 3), position(4, 2)] },
    { direction: Direction.EAST, starts: [position(1), position(2)], ends: [position(2), position(3)] },
    { direction: Direction.SOUTH, starts: [position(4, 2), position(4, 3)], ends: [position(4, 3), position(4, 4)] },
    { direction: Direction.WEST, starts: [position(5), position(4)], ends: [position(4), position(3)] },
  ])('pushes one robot $direction and preserves both facing directions', ({ direction, starts, ends }) => {
    const { robots, players, cards, game } = createGame(starts)
    robots[0].turn([Direction.EAST, Direction.NORTH, Direction.WEST, Direction.SOUTH].indexOf(direction))
    const facing = robots.map((robot) => robot.direction)
    const moveProgram = programLeadingWith(cards, 'MOVE_1')
    const waitProgram = programLeadingWith(cards, 'REPEAT_ROUTINE')
    game.submitProgram(players[0].id, moveProgram.map((card) => card.id))._unsafeUnwrap()
    for (const player of players.slice(1)) game.submitProgram(player.id, waitProgram.map((card) => card.id))._unsafeUnwrap()

    // Priority (distance to antenna) can put a waiting robot's no-op Repeat Routine ahead of robots[0]'s move.
    let action = playRobotAction(game).action
    while (action.robotId !== robots[0].id) action = playRobotAction(game).action

    expect(robots.map((robot) => game.getRobotPosition(robot.id))).toEqual(ends)
    expect(robots.map((robot) => robot.direction)).toEqual(facing)
  })

  it.each([
    { direction: Direction.NORTH, starts: [position(4, 4), position(4, 3), position(4, 2)] },
    { direction: Direction.EAST, starts: [position(1), position(2), position(3)] },
    { direction: Direction.SOUTH, starts: [position(4, 2), position(4, 3), position(4, 4)] },
    { direction: Direction.WEST, starts: [position(5), position(4), position(3)] },
  ])('blocks the step $direction when another robot is behind the pushed robot', ({ direction, starts }) => {
    const { robots, players, cards, game } = createGame(starts)
    robots[0].turn([Direction.EAST, Direction.NORTH, Direction.WEST, Direction.SOUTH].indexOf(direction))
    const facing = robots.map((robot) => robot.direction)
    const moveProgram = programLeadingWith(cards, 'MOVE_1')
    const waitProgram = programLeadingWith(cards, 'REPEAT_ROUTINE')
    game.submitProgram(players[0].id, moveProgram.map((card) => card.id))._unsafeUnwrap()
    for (const player of players.slice(1)) game.submitProgram(player.id, waitProgram.map((card) => card.id))._unsafeUnwrap()

    let result = playRobotAction(game)
    while (result.action.robotId !== robots[0].id) result = playRobotAction(game)

    expect(result.pushedRobots).toEqual([])
    expect(robots.map((robot) => game.getRobotPosition(robot.id))).toEqual(starts)
    expect(robots.map((robot) => robot.direction)).toEqual(facing)
  })

  it.each([0, 1])('rejects the push when boundary %s has a wall on either side', (boundary) => {
    for (const side of ['source', 'destination'] as const) {
      const tiles = grid()
      const x = 1 + boundary + (side === 'destination' ? 1 : 0)
      tiles[3][x] = new EmptyTile([side === 'source' ? Direction.EAST : Direction.WEST])
      const starts = [position(1), position(2)]
      const { robots, players, cards, game } = createGame(starts, tiles)
      const moveProgram = programLeadingWith(cards, 'MOVE_1')
      game.submitProgram(players[0].id, moveProgram.map((card) => card.id))._unsafeUnwrap()
      for (const player of players.slice(1)) game.submitProgram(player.id, cards.slice(0, 5).map((card) => card.id))._unsafeUnwrap()

      expect(playRobotAction(game).action.robotId).toBe(robots[0].id)

      expect(robots.map((robot) => game.getRobotPosition(robot.id))).toEqual(starts)
    }
  })

  it('rejects the push when the pushed robot would enter the priority antenna', () => {
    const starts = [position(1), position(2)]
    const { robots, players, cards, game } = createGame(starts, grid(), { ...position(3), angle: 0 })
    const moveProgram = programLeadingWith(cards, 'MOVE_1')
    const waitProgram = programLeadingWith(cards, 'REPEAT_ROUTINE')
    game.submitProgram(players[0].id, moveProgram.map((card) => card.id))._unsafeUnwrap()
    for (const player of players.slice(1)) game.submitProgram(player.id, waitProgram.map((card) => card.id))._unsafeUnwrap()

    let action = playRobotAction(game).action
    while (action.robotId !== robots[0].id) action = playRobotAction(game).action

    expect(robots.map((robot) => game.getRobotPosition(robot.id))).toEqual(starts)
  })

  it('keeps successful steps when a later push is blocked by a wall', () => {
    const tiles = grid()
    tiles[3][4] = new EmptyTile([Direction.EAST])
    const { robots, players, cards, game } = createGame([position(1), position(2)], tiles)
    const moveProgram = programLeadingWith(cards, 'MOVE_3')
    game.submitProgram(players[0].id, moveProgram.map((card) => card.id))._unsafeUnwrap()
    for (const player of players.slice(1)) game.submitProgram(player.id, cards.slice(0, 5).map((card) => card.id))._unsafeUnwrap()

    expect(playRobotAction(game).action.robotId).toBe(robots[0].id)

    expect(robots.map((robot) => game.getRobotPosition(robot.id))).toEqual([position(3), position(4)])
  })

  it('keeps successful steps and stops when the pushed robot reaches another robot', () => {
    const { robots, players, cards, game } = createGame([position(1), position(2), position(4)])
    const moveProgram = programLeadingWith(cards, 'MOVE_3')
    game.submitProgram(players[0].id, moveProgram.map((card) => card.id))._unsafeUnwrap()
    for (const player of players.slice(1)) game.submitProgram(player.id, cards.slice(0, 5).map((card) => card.id))._unsafeUnwrap()

    const result = playRobotAction(game)
    expect(result.action.robotId).toBe(robots[0].id)

    // Step 1 pushes robots[1] next to robots[2]; step 2 would push two robots, so it is blocked.
    expect(robots.map((robot) => game.getRobotPosition(robot.id))).toEqual([position(2), position(3), position(4)])
    expect(result.pushedRobots).toEqual([{ robotId: robots[1].id, position: position(3), direction: Direction.NORTH }])
  })

  it.each([
    { instruction: 'MOVE_1', steps: 1 },
    { instruction: 'MOVE_2', steps: 2 },
    { instruction: 'MOVE_3', steps: 3 },
    { instruction: 'BACK_UP', steps: 1 },
  ] as const)('pushes using $instruction without consuming another robot\'s action', ({ instruction, steps }) => {
    const { robots, players, cards, game } = createGame([position(1), position(2)])
    if (instruction === 'BACK_UP') robots[0].turn(2)
    const facing = robots.map((robot) => robot.direction)
    const program = programLeadingWith(cards, instruction)
    for (const player of players) game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).action.robotId).toBe(robots[0].id)

    expect(robots.map((robot) => game.getRobotPosition(robot.id))).toEqual([position(1 + steps), position(2 + steps)])
    expect(robots.map((robot) => robot.direction)).toEqual(facing)
    expect(players.map((player) => player.registers.slots)).toEqual(players.map(() => program))
    expect(game.currentRegister).toBe(0)
    expect(resolveRobotAction(game).action).toMatchObject({
      robotId: robots[1].id,
      position: position(2 + steps, instruction === 'BACK_UP' ? 4 : 3 - steps),
      direction: Direction.NORTH,
    })
    expect(game.currentRegister).toBe(1)
  })

  it.each(['pit', 'edge'] as const)('reboots a robot pushed into a %s and continues the movement card', (hazard) => {
    const tiles = grid()
    if (hazard === 'pit') tiles[3][8] = new PitTile()
    const starts = hazard === 'pit'
      ? [position(6), position(7)]
      : [position(7), position(8)]
    const { robots, players, cards, reboot, game } = createGame(starts, tiles)
    const moveProgram = programLeadingWith(cards, 'MOVE_2')
    game.submitProgram(players[0].id, moveProgram.map((card) => card.id))._unsafeUnwrap()
    for (const player of players.slice(1)) game.submitProgram(player.id, cards.slice(0, 5).map((card) => card.id))._unsafeUnwrap()

    expect(playRobotAction(game).action.robotId).toBe(robots[0].id)

    // Step 1 pushes robots[1] into the hazard; step 2 takes robots[0] in after it.
    expect(robots.map((robot) => game.getRobotPosition(robot.id))).toEqual([reboot, position(reboot.x + 1, reboot.y)])
    expect(robots.map((robot) => robot.direction)).toEqual([Direction.EAST, Direction.NORTH])
  })

  it('does not trigger a pit reboot through a wall in front of the pushed robot', () => {
    const tiles = grid()
    tiles[3][4] = new PitTile([Direction.WEST])
    const starts = [position(2), position(3)]
    const { robots, players, cards, game } = createGame(starts, tiles)
    const moveProgram = programLeadingWith(cards, 'MOVE_1')
    game.submitProgram(players[0].id, moveProgram.map((card) => card.id))._unsafeUnwrap()
    for (const player of players.slice(1)) game.submitProgram(player.id, cards.slice(0, 5).map((card) => card.id))._unsafeUnwrap()

    expect(playRobotAction(game).action.robotId).toBe(robots[0].id)

    expect(robots.map((robot) => game.getRobotPosition(robot.id))).toEqual(starts)
  })

  it('never lets a robot pushed into a pit act again in the same round', () => {
    const tiles = grid()
    tiles[3][3] = new PitTile()
    const { players, robots, cards, reboot, game } = createGame([position(1), position(2)], tiles)
    const program = (['MOVE_1', 'TURN_LEFT', 'TURN_RIGHT', 'BACK_UP', 'U_TURN'] as const)
      .map((instruction) => cards.find((card) => card.instruction === instruction)!)
    for (const player of players) game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).action.robotId).toBe(robots[0].id)
    expect(game.getRobotPosition(robots[1].id)).toEqual(reboot)
    expect(players[1].registers.slots).toEqual([null, null, null, null, null])
    expect(game.registerViewsFor(players[1])).toEqual(Array.from({ length: 5 }, () => ({ kind: 'empty' })))

    const remaining = Array.from({ length: 4 }, () => resolveRobotAction(game))
    expect(remaining.map(({ registerIndex, action }) => [registerIndex, action.robotId])).toEqual(
      [1, 2, 3, 4].map((registerIndex) => [registerIndex, robots[0].id]),
    )
    expect(remaining.map(({ roundConcluded }) => roundConcluded)).toEqual([false, false, false, true])
    expect(game.lastActivePhase).toBe('programming')
    expect(() => game.executeNextStep()).toThrow()
  })

  it('can push a robot again immediately after it has rebooted', () => {
    const tiles = grid()
    tiles[3][3] = new PitTile()
    const board = createTestBoard(tiles, { x: Integer(0), y: Integer(0), angle: 0 }, position(2))
    const moverDeck = [
      new Card('move-a', 'MOVE_1'),
      new Card('turn', 'TURN_LEFT'),
      new Card('move-b', 'MOVE_1'),
      new Card('filler-a', 'TURN_RIGHT'),
      new Card('filler-b', 'U_TURN'),
    ]
    const moverPlacement = createTestPlacement(position(1), { direction: Direction.EAST, deck: new Deck(moverDeck) })
    const mover = moverPlacement.player
    const bystanderDeck = [
      new Card('wait-a', 'REPEAT_ROUTINE'),
      new Card('wait-b', 'REPEAT_ROUTINE'),
      new Card('wait-c', 'REPEAT_ROUTINE'),
      new Card('filler-c', 'TURN_RIGHT'),
      new Card('filler-d', 'U_TURN'),
    ]
    const bystanderPlacement = createTestPlacement(position(2), { direction: Direction.NORTH, deck: new Deck(bystanderDeck) })
    const bystander = bystanderPlacement.player
    const game = createTestGame({ board, players: [moverPlacement, bystanderPlacement] })
    game.submitProgram(mover.id, moverDeck.map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(bystander.id, bystanderDeck.map((card) => card.id))._unsafeUnwrap()

    expect(game.executeNextStep().type).toBe('reboot')
    expect(game.pendingDecisions?.playerId).toBe(bystander.id)
    submitRebootFacing(game, bystander.id, 'WEST')._unsafeUnwrap()
    expect(playRobotAction(game).reboots).toEqual([
      { robotId: bystander.robot.id, fellAt: position(3), landedAt: position(2, 2), direction: Direction.WEST },
    ])
    resolveEnvironment(game)
    expect(game.getRobotPosition(mover.robot.id)).toEqual(position(2))
    expect(game.getRobotPosition(bystander.robot.id)).toEqual(position(2, 2))

    expect(resolveRobotAction(game).action).toMatchObject({ robotId: mover.robot.id, card: moverDeck[1] })
    expect(resolveRobotAction(game)).toMatchObject({
      action: { robotId: mover.robot.id, card: moverDeck[2] },
      pushedRobots: [{ robotId: bystander.robot.id, position: position(2, 1), direction: Direction.WEST }],
    })

    expect(game.getRobotPosition(mover.robot.id)).toEqual(position(2, 2))
    expect(game.getRobotPosition(bystander.robot.id)).toEqual(position(2, 1))
    expect(bystander.robot.direction).toBe(Direction.WEST)
    expect(resolveRobotAction(game).action.robotId).toBe(mover.robot.id)
    expect(resolveRobotAction(game).roundConcluded).toBe(true)
  })

  it('can push a robot that already acted without activating it again', () => {
    const { robots, players, cards, game } = createGame([position(2), position(3)])
    const turnsFirst = programLeadingWith(cards, 'TURN_LEFT')
    const movesFirst = cards.slice(0, 5)
    robots[1].turn(1)
    game.submitProgram(players[0].id, turnsFirst.map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(players[1].id, movesFirst.map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).action.robotId).toBe(robots[0].id)
    expect(resolveRobotAction(game).action.robotId).toBe(robots[1].id)

    expect(game.getRobotPosition(robots[0].id)).toEqual(position(1))
    expect(game.getRobotPosition(robots[1].id)).toEqual(position(2))
    expect(robots[0].direction).toBe(Direction.NORTH)
    expect(robots[1].direction).toBe(Direction.WEST)
    expect(game.currentRegister).toBe(1)
  })

  it('awards a pushed robot its checkpoint only when the register finishes', () => {
    const tiles = grid()
    tiles[3][3] = new EmptyTile([], 1)
    tiles[6][8] = new EmptyTile([], 2)
    const { players, cards, game } = createGame([position(1), position(2)], tiles)
    const turnsFirst = programLeadingWith(cards, 'TURN_LEFT')
    game.submitProgram(players[0].id, cards.slice(0, 5).map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(players[1].id, turnsFirst.map((card) => card.id))._unsafeUnwrap()

    resolveRobotAction(game)
    expect(game.getRobotPosition(players[1].robot.id)).toEqual(position(3))
    expect(players[1].lastCheckpoint).toBe(0)
    resolveRobotAction(game)
    expect(players[1].lastCheckpoint).toBe(1)
    expect(game.currentRegister).toBe(1)
  })
})
