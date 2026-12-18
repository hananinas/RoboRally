import { completeUpgrade, resolveEnvironment, resolveRobotAction, submitRebootFacing } from '../../activationTestHelper.js'
import { Integer } from '@/numbers'
import { describe, expect, it } from 'vitest'
import type { Instruction } from '@robo-rally/game-events'
import { Card, Direction, EmptyTile, PitTile, type Player, type Position, type Tile } from '@/domain/game/index'
import { Deck } from '@/domain/game/Deck'
import { createBoard } from '@/domain/game/board/BoardFactory'
import { TEST_MAP_LAYOUT } from '../../fixtures/boardLayouts.ts'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlayerSnapshot, programLeadingWith } from '../../fixtures.ts'

function createGame(
  pit = { x: Integer(1), y: Integer(1) },
  rebootTiles: readonly (Position & { clearanceDirection?: Direction })[] = [{ x: Integer(0), y: Integer(2) }],
  walls: readonly Direction[] = [],
  startTiles?: Position[],
) {
  const tiles: Tile[][] = createEmptyTileGrid(5, 3)
  tiles[pit.y][pit.x] = new PitTile(walls)
  const board = createTestBoard(tiles, { x: Integer(2), y: Integer(0), angle: Math.PI / 2 }, rebootTiles, startTiles)
  const cards = {
    MOVE_1: new Card('move-1', 'MOVE_1'),
    MOVE_2: new Card('move-2', 'MOVE_2'),
    MOVE_3: new Card('move-3', 'MOVE_3'),
    BACK_UP: new Card('back', 'BACK_UP'),
    TURN_LEFT: new Card('left', 'TURN_LEFT'),
    TURN_RIGHT: new Card('right', 'TURN_RIGHT'),
    U_TURN: new Card('uturn', 'U_TURN'),
  }
  const placement = createTestPlayerSnapshot({ x: Integer(0), y: Integer(1) }, {
    direction: Direction.EAST, deck: new Deck(Object.values(cards)),
  })
  const extras = (startTiles ?? []).map((position, index) => createTestPlayerSnapshot(position, {
    deck: new Deck(Object.values(cards).map((card) => new Card(`extra-${index}-${card.id}`, card.instruction))),
  }))
  const game = createTestGame({ board, players: [placement, ...extras] })
  const player = game.players[0]!
  return { robot: player.robot, player, cards, game, others: game.players.slice(1) }
}

describe('pit entry and rebooting', () => {
  it.each([
    { instruction: 'MOVE_1', pitX: 1 },
    { instruction: 'MOVE_2', pitX: 1 },
    { instruction: 'MOVE_2', pitX: 2 },
    { instruction: 'MOVE_3', pitX: 1 },
    { instruction: 'MOVE_3', pitX: 2 },
    { instruction: 'MOVE_3', pitX: 3 },
    { instruction: 'BACK_UP', pitX: 1 },
  ] as const)('reboots during $instruction on step $pitX', ({ instruction, pitX }) => {
    const { robot, player, cards, game } = createGame({ x: Integer(pitX), y: Integer(1) })
    if (instruction === 'BACK_UP') robot.turn(2)
    const direction = robot.direction
    const program = programLeadingWith(Object.values(cards), instruction)
    game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game)).toMatchObject({
      registerIndex: 0,
      pushedRobots: [],
      action: { robotId: robot.id, card: program[0], position: { x: Integer(0), y: Integer(2) }, direction },
    })
    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(0), y: Integer(2) })
    expect(player.registers.slots).toEqual([null, null, null, null, null])
    expect(game.lastActivePhase).toBe('upgrade')
    completeUpgrade(game)
    expect(player.hand.filter((card) => card.instruction === 'SPAM')).toHaveLength(2)
    expect(player.hand).toHaveLength(Object.values(cards).length + 2)
    expect(game.lastActivePhase).toBe('programming')
    expect(game.currentRegister).toBe(0)
  })

  it('does not reboot when a wall blocks a movement card from entering a pit', () => {
    const { robot, player, cards: c, game } = createGame({ x: Integer(1), y: Integer(1) }, undefined, [Direction.WEST])
    game.submitProgram(player.id, [c.MOVE_3, c.MOVE_1, c.TURN_LEFT, c.TURN_RIGHT, c.BACK_UP].map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).action.position).toEqual({ x: Integer(0), y: Integer(1) })
    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(0), y: Integer(1) })
  })

  it('pushes another robot into a pit and resolves a later fall during the same move', () => {
    const { robot, player, cards: c, game, others } = createGame(
      { x: Integer(3), y: Integer(1) },
      undefined,
      undefined,
      [{ x: Integer(2), y: Integer(1) }],
    )
    const other = others[0]!
    game.submitProgram(player.id, [c.MOVE_3, c.MOVE_1, c.TURN_LEFT, c.TURN_RIGHT, c.BACK_UP].map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(other.id, programLeadingWith(other.hand, 'TURN_LEFT').map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).action.robotId).toBe(other.robot.id)
    expect(resolveRobotAction(game).action.position).toEqual({ x: Integer(0), y: Integer(2) })
    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(0), y: Integer(2) })
    expect(game.getRobotPosition(other.robot.id)).toEqual({ x: Integer(1), y: Integer(2) })
  })

  it('reboots at the board boundary just like a pit', () => {
    const { robot, player, cards: c, game } = createGame()
    robot.turn(2)
    game.submitProgram(player.id, [c.MOVE_3, c.MOVE_1, c.TURN_LEFT, c.TURN_RIGHT, c.BACK_UP].map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).action.position).toEqual({ x: Integer(0), y: Integer(2) })
    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(0), y: Integer(2) })
    expect(robot.direction).toBe(Direction.WEST)
  })

  it('discards the rest of the round when the first register falls into a pit', () => {
    const { robot, player, cards: c, game } = createGame()
    const program = [c.MOVE_3, c.MOVE_1, c.TURN_LEFT, c.TURN_RIGHT, c.BACK_UP]
    game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()
    const result = resolveRobotAction(game)
    expect(result).toMatchObject({
      registerIndex: 0,
      pushedRobots: [],
      action: { robotId: robot.id, card: c.MOVE_3, position: { x: Integer(0), y: Integer(2) }, direction: Direction.EAST },
      roundConcluded: true,
    })
    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(0), y: Integer(2) })
    expect(player.registers.slots).toEqual([null, null, null, null, null])
    expect(game.lastActivePhase).toBe('upgrade')
    completeUpgrade(game)
    expect(player.hand.filter((card) => card.instruction === 'SPAM')).toHaveLength(2)
    expect(player.hand).toHaveLength(Object.values(c).length + 2)
    expect(player.hand).toEqual(expect.arrayContaining(Object.values(c)))
    expect(game.lastActivePhase).toBe('programming')
    expect(() => game.executeNextStep()).toThrow()
  })

  it('keeps its facing when rebooting onto the tile it vacated', () => {
    const { robot, player, cards: c, game } = createGame({ x: Integer(1), y: Integer(1) }, [{ x: Integer(0), y: Integer(1) }])
    const program = [c.MOVE_1, c.MOVE_2, c.MOVE_3, c.TURN_LEFT, c.TURN_RIGHT]
    game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()
    const result = resolveRobotAction(game)
    expect(result.action.position).toEqual({ x: Integer(0), y: Integer(1) })
    expect(result.action.direction).toBe(Direction.EAST)
    expect(result.roundConcluded).toBe(true)
    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(0), y: Integer(1) })
    expect(player.registers.slots).toEqual([null, null, null, null, null])
    expect(game.lastActivePhase).toBe('upgrade')
  })

  it('reboots on the reboot tile closest to the pit', () => {
    const rebootTiles = [{ x: Integer(4), y: Integer(2) }, { x: Integer(0), y: Integer(2) }]
    const { robot, player, cards: c, game } = createGame({ x: Integer(1), y: Integer(1) }, rebootTiles)
    game.submitProgram(player.id, programLeadingWith(Object.values(c), 'MOVE_1').map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).action.position).toEqual({ x: Integer(0), y: Integer(2) })
    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(0), y: Integer(2) })
  })

  it('breaks a tie between equally close reboot tiles in reading order', () => {
    const rebootTiles = [{ x: Integer(2), y: Integer(2) }, { x: Integer(0), y: Integer(0) }]
    const { player, cards: c, game } = createGame({ x: Integer(1), y: Integer(1) }, rebootTiles)
    game.submitProgram(player.id, programLeadingWith(Object.values(c), 'MOVE_1').map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).action.position).toEqual({ x: Integer(0), y: Integer(0) })
  })

  it('uses the next closest reboot tile when the closest one cannot be cleared', () => {
    const rebootTiles = [
      { x: Integer(0), y: Integer(2), clearanceDirection: Direction.WEST },
      { x: Integer(4), y: Integer(2), clearanceDirection: Direction.EAST },
    ]
    const { player, cards: c, game, others } = createGame(
      { x: Integer(1), y: Integer(1) }, rebootTiles, undefined, [{ x: Integer(2), y: Integer(1) }],
    )
    const earlier = others[0]!
    earlier.robot.turn(1) // NORTH -> WEST, also facing the pit
    game.submitProgram(player.id, programLeadingWith(Object.values(c), 'MOVE_1').map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(earlier.id, programLeadingWith(earlier.hand, 'MOVE_1').map((card) => card.id))._unsafeUnwrap()

    // (2,1) is nearer the antenna than (0,1), so that robot falls first and claims (0,2).
    expect(resolveRobotAction(game).action.position).toEqual({ x: Integer(0), y: Integer(2) })
    expect(resolveRobotAction(game).action.position).toEqual({ x: Integer(4), y: Integer(2) })
  })

  it('falls back to the nearest free tile when no reboot tile can be cleared', () => {
    const rebootTiles = [
      { x: Integer(0), y: Integer(2), clearanceDirection: Direction.WEST },
      { x: Integer(4), y: Integer(2), clearanceDirection: Direction.EAST },
    ]
    const { game, others } = createGame(
      { x: Integer(1), y: Integer(1) }, rebootTiles, undefined,
      [{ x: Integer(2), y: Integer(1) }, { x: Integer(1), y: Integer(0) }],
    )
    const fromEast = others[0]!
    const fromNorth = others[1]!
    fromEast.robot.turn(1) // NORTH -> WEST
    fromNorth.robot.turn(2) // NORTH -> SOUTH
    for (const each of game.players) {
      game.submitProgram(each.id, programLeadingWith(each.hand, 'MOVE_1').map((card) => card.id))._unsafeUnwrap()
    }

    expect(resolveRobotAction(game).action.position).toEqual({ x: Integer(0), y: Integer(2) })
    expect(resolveRobotAction(game).action.position).toEqual({ x: Integer(4), y: Integer(2) })
    // Both reboot tiles are taken, so the nearest free tile to (0,2) wins; (0,1) is
    // free again because its own robot is the one falling.
    expect(resolveRobotAction(game).action.position).toEqual({ x: Integer(0), y: Integer(1) })
  })

  it('skips the antenna when choosing a fallback for an occupied reboot tile', () => {
    const { robot, player, cards: c, game, others } = createGame(
      { x: Integer(1), y: Integer(1) }, [{ x: Integer(2), y: Integer(1), clearanceDirection: Direction.NORTH }],
      undefined, [{ x: Integer(1), y: Integer(0) }],
    )
    const other = others[0]!
    other.robot.turn(2) // NORTH -> SOUTH, facing the pit
    game.submitProgram(player.id, [c.MOVE_3, c.MOVE_1, c.TURN_LEFT, c.TURN_RIGHT, c.BACK_UP].map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(other.id, programLeadingWith(other.hand, 'MOVE_1').map((card) => card.id))._unsafeUnwrap()

    // (1,0) is nearer the antenna, so that robot falls first and claims the reboot tile.
    expect(resolveRobotAction(game).action).toMatchObject({
      robotId: other.robot.id, position: { x: Integer(2), y: Integer(1) },
    })

    const { action } = resolveRobotAction(game)
    expect(action.robotId).toBe(robot.id)
    expect(action.position).toEqual({ x: Integer(3), y: Integer(1) })
    expect(game.getRobotPosition(other.robot.id)).toEqual({ x: Integer(2), y: Integer(1) })
    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(3), y: Integer(1) })
  })

  it.each([
    { rebootTile: { x: Integer(0), y: Integer(1) }, expectedProgress: 1 },
  ])('evaluates checkpoints at the reboot destination $rebootTile', ({ rebootTile, expectedProgress }) => {
    const board = createTestBoard([
      [new EmptyTile(), new EmptyTile([], 2), new PitTile()],
      [new EmptyTile(), new EmptyTile([], 1), new EmptyTile()],
      [new EmptyTile([], 3), new EmptyTile(), new EmptyTile()],
    ], { x: Integer(2), y: Integer(1), angle: Math.PI / 2 }, rebootTile)
    const instructions: Instruction[] = ['MOVE_3', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN', 'BACK_UP']
    const program = instructions.map((instruction, index) => new Card(`card-${index}`, instruction))
    const placement = createTestPlayerSnapshot({ x: Integer(0), y: Integer(0) }, {
      direction: Direction.EAST, deck: new Deck(program),
    })
    const game = createTestGame({ board, players: [placement] })
    const player = game.players[0]!
    player.completeCheckpoint(1)
    game.submitProgram(player.id, program.map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).action.position).toEqual(rebootTile)
    expect(player.lastCheckpoint).toBe(expectedProgress)
    expect(player.registers.slots).toEqual([null, null, null, null, null])
  })
})

function createRoundGame(instructions: readonly Instruction[]) {
  const tiles = createEmptyTileGrid(5, 5)
  tiles[2][0] = new PitTile()
  const board = createTestBoard(tiles, { x: Integer(4), y: Integer(4), angle: 0 }, { x: Integer(1), y: Integer(0) })
  const deck = instructions.map((instruction, index) => new Card(`card-${index}`, instruction))
  const placement = createTestPlayerSnapshot({ x: Integer(1), y: Integer(2) }, {
    direction: Direction.EAST, deck: new Deck(deck),
  })
  const game = createTestGame({ board, players: [placement] })
  const player = game.players[0]!
  return { robot: player.robot, player, deck, game }
}

describe('reboot cancels the rest of the round', () => {
  it('falls in register 1, executes nothing afterwards, and returns to programming', () => {
    const { robot, player, deck, game } = createRoundGame(['U_TURN', 'MOVE_1', 'MOVE_2', 'TURN_LEFT', 'TURN_RIGHT'])
    game.submitProgram(player.id, deck.map((card) => card.id))._unsafeUnwrap()
    expect(resolveRobotAction(game).action).toMatchObject({
      robotId: robot.id, position: { x: Integer(1), y: Integer(2) }, direction: Direction.WEST,
    })
    expect(game.executeNextStep().type).toBe('reboot')
    submitRebootFacing(game, player.id, 'WEST')._unsafeUnwrap()
    expect(game.executeNextStep()).toMatchObject({
      type: 'robot',
      result: {
        registerIndex: 1,
        action: { robotId: robot.id, card: deck[1], position: { x: Integer(1), y: Integer(0) }, direction: Direction.WEST },
        reboots: [{ robotId: robot.id, fellAt: { x: 0, y: 2 }, landedAt: { x: 1, y: 0 } }],
        roundConcluded: false,
      },
    })
    expect(game.registerViewsFor(player.id).slice(2)).toEqual(Array.from({ length: 3 }, () => ({ kind: 'empty' })))
    expect(resolveEnvironment(game)).toBe(true)
    expect(game.getRobotPosition(robot.id)).toEqual({ x: Integer(1), y: Integer(0) })
    expect(player.registers.slots).toEqual([null, null, null, null, null])
    expect(game.lastActivePhase).toBe('upgrade')
    completeUpgrade(game)
    expect(player.hand).toEqual(expect.arrayContaining(deck))
    expect(game.lastActivePhase).toBe('programming')
    expect(game.currentRegister).toBe(0)
    expect(() => game.executeNextStep()).toThrow()
  })

  it('still resolves every remaining register for the other robots after one reboots', () => {
    const tiles = createEmptyTileGrid(5, 5)
    tiles[2][2] = new PitTile()
    const board = createTestBoard(tiles, { x: Integer(4), y: Integer(4), angle: 0 }, { x: Integer(1), y: Integer(0) })
    const instructions: Instruction[] = ['TURN_LEFT', 'TURN_RIGHT', 'TURN_LEFT', 'TURN_RIGHT', 'MOVE_1']
    const cardsFor = (owner: string) => instructions.map((instruction, index) => new Card(`${owner}-${index}`, instruction))
    const fallerPlacement = createTestPlayerSnapshot({ x: Integer(1), y: Integer(2) }, {
      id: 'faller', direction: Direction.EAST, deck: new Deck(cardsFor('faller')),
    })
    const otherPlacement = createTestPlayerSnapshot({ x: Integer(3), y: Integer(3) }, {
      id: 'other', direction: Direction.EAST, deck: new Deck(cardsFor('other')),
    })
    const game = createTestGame({ board, players: [fallerPlacement, otherPlacement] })
    const fallerPlayer = game.players[0]!
    const otherPlayer = game.players[1]!
    const faller = fallerPlayer.robot
    const other = otherPlayer.robot
    const programFor = (player: Player, program: readonly Instruction[]) => {
      const hand = [...player.hand]
      return program.map((instruction) => hand.splice(hand.findIndex((card) => card.instruction === instruction), 1)[0])
    }
    game.submitProgram(fallerPlayer.id, programFor(fallerPlayer, ['MOVE_1', 'TURN_LEFT', 'TURN_RIGHT', 'TURN_LEFT', 'TURN_RIGHT']).map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(otherPlayer.id, programFor(otherPlayer, instructions).map((card) => card.id))._unsafeUnwrap()
    const actions = Array.from({ length: 6 }, () => resolveRobotAction(game))
    expect(actions.map(({ registerIndex, action }) => [registerIndex, action.robotId])).toEqual([
      [0, other.id], [0, faller.id], [1, other.id], [2, other.id], [3, other.id], [4, other.id],
    ])
    expect(actions.map(({ roundConcluded }) => roundConcluded)).toEqual([false, false, false, false, false, true])
    expect(game.getRobotPosition(faller.id)).toEqual({ x: Integer(1), y: Integer(0) })
    expect(game.getRobotPosition(other.id)).toEqual({ x: Integer(4), y: Integer(3) })
    expect(fallerPlayer.registers.slots).toEqual([null, null, null, null, null])
    expect(otherPlayer.registers.slots).toEqual([null, null, null, null, null])
    expect(game.lastActivePhase).toBe('upgrade')
  })

  it('lets the rebooted robot act normally once the next round starts', () => {
    const { robot, player, deck, game } = createRoundGame(['U_TURN', 'MOVE_1', 'MOVE_2', 'TURN_LEFT', 'TURN_RIGHT'])
    game.submitProgram(player.id, deck.map((card) => card.id))._unsafeUnwrap()
    resolveRobotAction(game)
    expect(resolveRobotAction(game).roundConcluded).toBe(true)
    expect(game.lastActivePhase).toBe('upgrade')
    completeUpgrade(game)
    expect(game.lastActivePhase).toBe('programming')
    const nextProgram = player.hand.slice(0, 5).map((card) => card.id)
    game.submitProgram(player.id, nextProgram)._unsafeUnwrap()
    expect(game.lastActivePhase).toBe('activation')
    expect(game.currentRegister).toBe(0)
    expect(resolveRobotAction(game).action).toMatchObject({ robotId: robot.id, card: { id: nextProgram[0] } })
  })
})

describe('reboots reported in action results', () => {
  const moveCards = () => [
    new Card('move-3', 'MOVE_3'), new Card('move-1', 'MOVE_1'), new Card('left', 'TURN_LEFT'),
    new Card('right', 'TURN_RIGHT'), new Card('uturn', 'U_TURN'),
  ]

  // Regression: the reboot tile (13,2) is on the path, so the final position alone hides the fall.
  it('reports the fall when MOVE_3 crosses a reboot tile into a pit on Test Map', () => {
    const board = createBoard(TEST_MAP_LAYOUT)
    const cards = moveCards()
    const placement = createTestPlayerSnapshot({ x: Integer(13), y: Integer(1) }, {
      direction: Direction.SOUTH, deck: new Deck(cards),
    })
    const game = createTestGame({ board, players: [placement] })
    const player = game.players[0]!
    game.submitProgram(player.id, cards.map((card) => card.id))._unsafeUnwrap()

    const result = resolveRobotAction(game)

    expect(result.action.position).toEqual({ x: 13, y: 2 })
    expect(result.reboots).toEqual([{ robotId: player.robot.id, fellAt: { x: 13, y: 4 }, landedAt: { x: 13, y: 2 }, direction: Direction.SOUTH }])
  })

  it('reports the square just outside the board when a robot drives off the edge', () => {
    const { robot, player, cards: c, game } = createGame()
    robot.turn(2) // EAST -> WEST, facing the edge
    game.submitProgram(player.id, programLeadingWith(Object.values(c), 'MOVE_1').map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).reboots).toEqual([
      { robotId: robot.id, fellAt: { x: -1, y: 1 }, landedAt: { x: 0, y: 2 }, direction: Direction.WEST },
    ])
  })

  it('takes separate choices in fall order and keeps the first robot’s choice during clearance', () => {
    const tiles = createEmptyTileGrid(5, 3)
    tiles[1][2] = new PitTile()
    const board = createTestBoard(
      tiles,
      { x: Integer(0), y: Integer(0), angle: Math.PI / 2 },
      [{ x: Integer(0), y: Integer(2) }, { x: Integer(4), y: Integer(2) }],
    )
    const pusherCards = moveCards()
    const pushedCards = moveCards().map((card) => new Card(`pushed-${card.id}`, card.instruction))
    // The pusher at (0,1) is closer to the antenna (0,0), so it acts first.
    const pusherPlacement = createTestPlayerSnapshot({ x: Integer(0), y: Integer(1) }, {
      id: 'pusher', direction: Direction.EAST, deck: new Deck(pusherCards),
    })
    const pushedPlacement = createTestPlayerSnapshot({ x: Integer(1), y: Integer(1) }, {
      id: 'pushed', direction: Direction.NORTH, deck: new Deck(pushedCards),
    })
    const game = createTestGame({ board, players: [pusherPlacement, pushedPlacement] })
    const pusher = game.players[0]!
    const pushed = game.players[1]!
    game.submitProgram(pusher.id, pusherCards.map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(pushed.id, programLeadingWith(pushedCards, 'TURN_LEFT').map((card) => card.id))._unsafeUnwrap()

    // Both fall at (2,1). The pushed robot takes (0,2), then is moved east so the pusher can land there.
    expect(game.executeNextStep().type).toBe('reboot')
    const first = game.pendingDecisions!
    expect(first.playerId).toBe(pushed.id)
    expect(submitRebootFacing(game, pusher.id, 'SOUTH').isErr()).toBe(true)
    submitRebootFacing(game, pushed.id, 'WEST')._unsafeUnwrap()
    expect(game.executeNextStep().type).toBe('reboot')
    const next = game.pendingDecisions!
    expect(next.playerId).toBe(pusher.id)
    expect(next.id).not.toBe(first.id)
    submitRebootFacing(game, pusher.id, 'SOUTH')._unsafeUnwrap()
    const step = game.executeNextStep()
    if (step.type !== 'robot') throw new Error('Expected the resolved robot action')
    const { result } = step
    expect(result.action.robotId).toBe(pusher.robot.id)
    expect(result.reboots).toEqual([
      { robotId: pushed.robot.id, fellAt: { x: 2, y: 1 }, landedAt: { x: 0, y: 2 }, direction: Direction.WEST },
      {
        robotId: pusher.robot.id, fellAt: { x: 2, y: 1 }, landedAt: { x: 0, y: 2 }, direction: Direction.SOUTH,
        clearance: { robotId: pushed.robot.id, from: { x: 0, y: 2 }, to: { x: 1, y: 2 }, direction: Direction.WEST },
      },
    ])
    expect(result.pushedRobots).toEqual([{ robotId: pushed.robot.id, position: { x: 1, y: 2 }, direction: Direction.WEST }])
  })

  // A pushed robot can land back where it started. pushedRobots then leaves it out, and only
  // reboots shows that it fell.
  it('reports a pushed robot that reboots onto its starting tile only in reboots', () => {
    const tiles = createEmptyTileGrid(5, 3)
    tiles[1][3] = new PitTile()
    tiles[1][1] = new EmptyTile([Direction.NORTH])
    const board = createTestBoard(
      tiles,
      { x: Integer(0), y: Integer(0), angle: Math.PI / 2 },
      [{ x: Integer(1), y: Integer(1), clearanceDirection: Direction.NORTH }, { x: Integer(4), y: Integer(2) }],
    )
    const pusherCards = moveCards()
    const pushedCards = moveCards().map((card) => new Card(`pushed-${card.id}`, card.instruction))
    const pusherPlacement = createTestPlayerSnapshot({ x: Integer(0), y: Integer(1) }, {
      id: 'pusher', direction: Direction.EAST, deck: new Deck(pusherCards),
    })
    const pushedPlacement = createTestPlayerSnapshot({ x: Integer(1), y: Integer(1) }, {
      id: 'pushed', direction: Direction.NORTH, deck: new Deck(pushedCards),
    })
    const game = createTestGame({ board, players: [pusherPlacement, pushedPlacement] })
    const pusher = game.players[0]!
    const pushed = game.players[1]!
    game.submitProgram(pusher.id, pusherCards.map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(pushed.id, programLeadingWith(pushedCards, 'TURN_LEFT').map((card) => card.id))._unsafeUnwrap()

    const result = resolveRobotAction(game)

    // MOVE_3 pushes the robot from (1,1) into the pit at (3,1); by then (1,1) is free again,
    // so it reboots where it started. The pusher follows it in and takes the other tile.
    expect(result.action.position).toEqual({ x: 4, y: 2 })
    expect(result.pushedRobots).toEqual([])
    expect(result.reboots).toEqual([
      { robotId: pushed.robot.id, fellAt: { x: 3, y: 1 }, landedAt: { x: 1, y: 1 }, direction: Direction.NORTH },
      { robotId: pusher.robot.id, fellAt: { x: 3, y: 1 }, landedAt: { x: 4, y: 2 }, direction: Direction.EAST },
    ])
  })

  it('reports no reboots when nobody falls', () => {
    const { player, cards: c, game } = createGame()
    game.submitProgram(player.id, programLeadingWith(Object.values(c), 'TURN_LEFT').map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game).reboots).toEqual([])
  })
})
