import { resolveRobotAction } from '../../../activationTestHelper.js'
import { describe, expect, expectTypeOf, it } from 'vitest'
import type { Instruction } from '@robo-rally/game-events'
import type {
  CardsDealt,
  EnvironmentStepResolved,
  PublicGameState,
  RobotActionResolved,
  Tile as TilePayload,
} from '@robo-rally/game-events'
import {
  Card,
  Deck,
  Direction,
  EmptyTile,
  EnergyTile,
  GearTile,
  PitTile,
  createBoard,
  type Player,
  type TileKind,
} from '@/domain/game/index'
import {
  presentCardsDealt,
  presentEnvironmentStepResolved,
  presentPlayerState,
  presentPublicGameState,
  presentRobotActionResolved,
} from '@/transport/socketio/presenters/gamePresenter.ts'
import { Integer } from '@/numbers'
import { createStandardTestGame, createTestBoard, createTestGame, createTestPlayer, createTestPlayerSnapshot } from '../../../fixtures.ts'
import { EMPTY_MAP_LAYOUT } from '../../../fixtures/boardLayouts.ts'

const COLOUR = '#e55f5f'

function seatFor(player: Player) {
  return {
    user: { userId: 'user-red', username: 'Red' },
    player,
    colorHex: COLOUR,
    robotDesignId: 'tank',
    connectionId: 'connection-red',
  }
}

function createGameWithPlayer() {
  const game = createStandardTestGame(createBoard(EMPTY_MAP_LAYOUT), 1)
  const player = game.players[0]!
  return { gameId: game.id, game, player, seat: seatFor(player) }
}

describe('game presenter', () => {
  it('presents environment results without a card or domain directions', () => {
    const resolved = presentEnvironmentStepResolved('game', {
      roundConcluded: true, declaredWinner: null, programmingStarted: false, kind: 'GEARS',
      robots: [
        { robotId: 'robot', position: { x: Integer(2), y: Integer(3) }, direction: Direction.WEST },
        { robotId: 'other', position: { x: Integer(4), y: Integer(5) }, direction: Direction.EAST },
      ],
    })
    expectTypeOf(resolved).toEqualTypeOf<EnvironmentStepResolved>()
    expect(resolved).toEqual({
      gameId: 'game', kind: 'GEARS',
      robots: [
        { robotId: 'robot', position: { coordinate: { x: 2, y: 3 }, orientation: 'WEST' } },
        { robotId: 'other', position: { coordinate: { x: 4, y: 5 }, orientation: 'EAST' } },
      ],
    })
  })

  it('presents laser beams with orientations and the robot they hit', () => {
    const resolved = presentEnvironmentStepResolved('game', {
      roundConcluded: false, declaredWinner: null, programmingStarted: false, kind: 'LASERS',
      beams: [
        {
          origin: { x: Integer(4), y: Integer(2) }, direction: Direction.WEST, strength: 3,
          cells: 2, end: 'ROBOT', robotId: 'robot',
        },
        { origin: { x: Integer(0), y: Integer(0) }, direction: Direction.SOUTH, strength: 1, cells: 5, end: 'EDGE' },
      ],
    })
    expectTypeOf(resolved).toEqualTypeOf<EnvironmentStepResolved>()
    expect(resolved).toEqual({
      gameId: 'game', kind: 'LASERS',
      beams: [
        { origin: { x: 4, y: 2 }, orientation: 'WEST', strength: 3, cells: 2, end: 'ROBOT', robotId: 'robot' },
        { origin: { x: 0, y: 0 }, orientation: 'SOUTH', strength: 1, cells: 5, end: 'EDGE' },
      ],
    })
  })

  it('presents the energy a Power Up gave, and nothing for other actions', () => {
    const { game, player } = createGameWithPlayer()
    const result = {
      playerId: player.id, registerIndex: 0, pushedRobots: [], reboots: [],
      roundConcluded: false, declaredWinner: null, programmingStarted: false,
      action: {
        robotId: player.robot.id, card: new Card('power-up', 'POWER_UP'), resolvedInstruction: 'POWER_UP' as const,
        position: { x: Integer(2), y: Integer(3) }, direction: Direction.EAST,
      },
    }

    expect(presentRobotActionResolved(game.id, { ...result, energy: 4 })).toMatchObject({
      instruction: 'POWER_UP', resolvedInstruction: 'POWER_UP', energy: 4,
    })
    expect(presentRobotActionResolved(game.id, result)).not.toHaveProperty('energy')
  })

  it('presents collected energy with plain coordinates', () => {
    const resolved = presentEnvironmentStepResolved('game', {
      roundConcluded: false, declaredWinner: null, programmingStarted: false, kind: 'ENERGY',
      energyCollected: [
        { playerId: 'red', position: { x: Integer(2), y: Integer(3) }, source: 'TILE', energy: 1 },
        { playerId: 'blue', position: { x: Integer(4), y: Integer(5) }, source: 'BANK', energy: 3 },
      ],
    })

    expect(resolved).toEqual({
      gameId: 'game', kind: 'ENERGY',
      energyCollected: [
        { playerId: 'red', position: { x: 2, y: 3 }, source: 'TILE', energy: 1 },
        { playerId: 'blue', position: { x: 4, y: 5 }, source: 'BANK', energy: 3 },
      ],
    })
  })

  it('presents each player energy in the public player state', () => {
    const { game, player } = createGameWithPlayer()
    expect(presentPlayerState(game, player, 'Red', true).energy).toBe(5)

    player.gainEnergy()
    player.gainEnergy()

    expect(presentPlayerState(game, player, 'Red', true)).toMatchObject({ playerId: player.id, energy: 7 })
  })

  it('serializes pushed robots and reboots, in order, alongside the acting robot', () => {
    const { game, player } = createGameWithPlayer()
    const card = new Card('move-1', 'MOVE_1')
    const resolved = presentRobotActionResolved(game.id, {
      playerId: player.id,
      registerIndex: 0,
      action: {
        robotId: player.robot.id,
        card,
        resolvedInstruction: 'MOVE_1',
        position: { x: Integer(2), y: Integer(3) },
        direction: Direction.EAST,
      },
      pushedRobots: [
        { robotId: 'pushed', position: { x: Integer(3), y: Integer(3) }, direction: Direction.NORTH },
        { robotId: 'rebooted', position: { x: Integer(0), y: Integer(0) }, direction: Direction.WEST },
      ],
      reboots: [
        { robotId: 'rebooted', fellAt: { x: Integer(-1), y: Integer(3) }, landedAt: { x: Integer(0), y: Integer(0) } },
        { robotId: player.robot.id, fellAt: { x: Integer(2), y: Integer(4) }, landedAt: { x: Integer(2), y: Integer(3) } },
      ],
      roundConcluded: false,
      declaredWinner: null,
      programmingStarted: false,
    })

    expect(resolved.pushedRobots).toEqual([
      { robotId: 'pushed', position: { coordinate: { x: 3, y: 3 }, orientation: 'NORTH' } },
      { robotId: 'rebooted', position: { coordinate: { x: 0, y: 0 }, orientation: 'WEST' } },
    ])
    expect(resolved.reboots).toEqual([
      { robotId: 'rebooted', fellAt: { x: -1, y: 3 }, landedAt: { x: 0, y: 0 } },
      { robotId: player.robot.id, fellAt: { x: 2, y: 4 }, landedAt: { x: 2, y: 3 } },
    ])
  })

  it('keeps domain tile kinds exhaustively compatible with public tile types', () => {
    expectTypeOf<TileKind>().toEqualTypeOf<TilePayload['type']>()
  })

  it('serializes pits alongside empty tiles, walls and checkpoints', () => {
    const board = createTestBoard([[
      new EmptyTile(),
      new PitTile(),
      new PitTile([Direction.NORTH, Direction.WEST]),
      new EmptyTile([Direction.SOUTH], 1),
    ]], { x: Integer(2), y: Integer(0), angle: Math.PI / 2 }, { x: Integer(0), y: Integer(0) })
    const game = createTestGame({ board, players: [] })
    const state = presentPublicGameState(game, { status: 'IDLE' }, [], null)

    expect(state.checkpointCount).toBe(1)
    expect(state.board.tiles).toEqual([
      { position: { x: 0, y: 0 }, type: 'REBOOT', clearanceDirection: 'EAST' },
      { position: { x: 1, y: 0 }, type: 'PIT' },
      { position: { x: 2, y: 0 }, type: 'PIT', walls: ['NORTH', 'WEST'] },
      { position: { x: 3, y: 0 }, type: 'EMPTY', walls: ['SOUTH'], checkpointNumber: 1 },
    ])
  })

  it('serializes gear directions and walls without adding rotation to other tiles', () => {
    const board = createTestBoard([[
      new EmptyTile(),
      new GearTile('CLOCKWISE', [Direction.NORTH]),
      new GearTile('COUNTERCLOCKWISE', [Direction.SOUTH, Direction.WEST]),
      new PitTile(),
    ]], { x: Integer(3), y: Integer(0), angle: 0 }, { x: Integer(0), y: Integer(0) })
    const game = createTestGame({ board, players: [] })

    expect(presentPublicGameState(game, { status: 'IDLE' }, [], null).board.tiles).toEqual([
      { position: { x: 0, y: 0 }, type: 'REBOOT', clearanceDirection: 'EAST' },
      { position: { x: 1, y: 0 }, type: 'GEAR', rotation: 'CLOCKWISE', walls: ['NORTH'] },
      { position: { x: 2, y: 0 }, type: 'GEAR', rotation: 'COUNTERCLOCKWISE', walls: ['SOUTH', 'WEST'] },
      { position: { x: 3, y: 0 }, type: 'PIT' },
    ])
  })

  it('serializes energy tiles with their cube and walls', () => {
    const board = createTestBoard([[
      new EmptyTile(),
      new EnergyTile(),
      new EnergyTile([Direction.EAST]),
      new EmptyTile(),
    ]], { x: Integer(3), y: Integer(0), angle: 0 }, { x: Integer(0), y: Integer(0) })
    const game = createTestGame({ board })

    expect(presentPublicGameState(game, { status: 'IDLE' }, [], null).board.tiles).toEqual([
      { position: { x: 0, y: 0 }, type: 'REBOOT', clearanceDirection: 'EAST' },
      { position: { x: 1, y: 0 }, type: 'ENERGY', energyCube: true },
      { position: { x: 2, y: 0 }, type: 'ENERGY', energyCube: true, walls: ['EAST'] },
      { position: { x: 3, y: 0 }, type: 'EMPTY' },
    ])
  })

  it('presents a complete public programming state in row-major order', () => {
    const { gameId, game, player, seat } = createGameWithPlayer()
    const state = presentPublicGameState(game, { status: 'IDLE' }, [seat], null)

    expectTypeOf(state).toEqualTypeOf<PublicGameState>()
    expect(state).toMatchObject({
      gameId,
      checkpointCount: 2,
      board: { width: 21, height: 15 },
      phase: 'PROGRAMMING',
      winner: null,
      upgradeShop: null,
      robots: [
        {
          robotId: player.robot.id,
          colour: COLOUR,
          playerId: player.id,
          position: {
            coordinate: { x: 10, y: 7 },
            orientation: 'NORTH',
          },
        },
      ],
    })
    expect(state.board.tiles).toHaveLength(315)
    expect(state.board.tiles[0]).toEqual({
      position: { x: 0, y: 0 },
      type: 'EMPTY',
    })
    expect(state.board.tiles.at(-1)).toEqual({
      position: { x: 20, y: 14 },
      type: 'EMPTY',
    })
    expect(state.board.tiles.filter((tile) => tile.checkpointNumber !== undefined)).toEqual([
      { position: { x: 10, y: 6 }, type: 'EMPTY', checkpointNumber: 1 },
      { position: { x: 8, y: 9 }, type: 'EMPTY', checkpointNumber: 2 },
    ])
  })

  it('maps tile walls and the activation phase to contract values', () => {
    const board = createTestBoard([
      [
        new EmptyTile([Direction.NORTH, Direction.WEST], 1),
        new EmptyTile(),
      ],
      [new EmptyTile(), new EmptyTile()],
    ], { x: Integer(1), y: Integer(0), angle: Math.PI / 2 }, { x: Integer(0), y: Integer(1) })
    const cards = Array.from(
      { length: 5 },
      (_, index) => new Card(`card-${index}`, 'MOVE_1'),
    )
    const placement = createTestPlayerSnapshot({ x: Integer(0), y: Integer(0) }, { direction: Direction.EAST, deck: new Deck(cards) })
    const game = createTestGame({ board, players: [placement] })
    const player = game.players[0]!
    game.submitProgram(player.id, cards.map((card) => card.id))

    const state = presentPublicGameState(game, { status: 'CLOSED' }, [seatFor(player)], null)

    expect(state.phase).toBe('EXECUTING')
    expect(state.board.tiles).toEqual([
      {
        position: { x: 0, y: 0 },
        type: 'EMPTY',
        walls: ['NORTH', 'WEST'],
        checkpointNumber: 1,
      },
      { position: { x: 1, y: 0 }, type: 'EMPTY' },
      { position: { x: 0, y: 1 }, type: 'REBOOT', clearanceDirection: 'EAST' },
      { position: { x: 1, y: 1 }, type: 'EMPTY' },
    ])
    expect(state.robots[0].position.orientation).toBe('EAST')
  })

  it('presents the upgrade phase and each player done flag', () => {
    const board = createTestBoard([
      [new EmptyTile(), new EmptyTile()],
      [new EmptyTile(), new EmptyTile()],
    ], { x: Integer(1), y: Integer(0), angle: Math.PI / 2 }, { x: Integer(0), y: Integer(1) })
    const cards = Array.from({ length: 5 }, (_, index) => new Card(`card-${index}`, 'TURN_LEFT'))
    const placements = [{ x: Integer(0), y: Integer(0) }, { x: Integer(1), y: Integer(1) }].map((position) =>
      createTestPlayerSnapshot(position, { direction: Direction.EAST, deck: new Deck(cards) }))
    const game = createTestGame({ board, players: placements })
    const seats = game.players.map((player, index) => ({
      user: { userId: `user-${index}`, username: `Player ${index}` }, player,
      colorHex: COLOUR, robotDesignId: 'tank', connectionId: `connection-${index}`,
    }))
    for (const player of game.players) game.submitProgram(player.id, cards.map((card) => card.id))
    while (!resolveRobotAction(game).roundConcluded) { /* resolve every register */ }
    game.markUpgradeDone(game.players[0]!.id)._unsafeUnwrap()

    const state = presentPublicGameState(game, { status: 'CLOSED' }, seats, null)

    expect(state.phase).toBe('UPGRADE')
    expect(state.players.map(({ upgradeDone }) => upgradeDone)).toEqual([true, false])
    expect(state.players.every(({ registers }) => registers.every((slot) => slot.status === 'EMPTY'))).toBe(true)
  })

  it('presents the winner once a player completes the final checkpoint', () => {
    const board = createTestBoard([
      [new EmptyTile(), new EmptyTile([], 1), new EmptyTile()],
    ], { x: Integer(2), y: Integer(0), angle: Math.PI / 2 }, { x: Integer(0), y: Integer(0) })
    const cards = Array.from({ length: 5 }, (_, index) => new Card(`card-${index}`, 'MOVE_1'))
    const placement = createTestPlayerSnapshot({ x: Integer(0), y: Integer(0) }, { direction: Direction.EAST, deck: new Deck(cards) })
    const game = createTestGame({ board, players: [placement] })
    const player = game.players[0]!
    game.submitProgram(player.id, cards.map((card) => card.id))
    expect(presentPublicGameState(game, { status: 'CLOSED' }, [], null).winner).toBeNull()

    resolveRobotAction(game)

    expect(game.winner).toBe(player.id)
    const winner = { playerId: player.id, username: 'Winner' }
    expect(presentPublicGameState(game, { status: 'CLOSED' }, [], winner).winner).toEqual(winner)
  })

  it('presents all dealt card instruction types without exposing domain objects', () => {
    const instructions: Instruction[] = [
      'MOVE_1', 'MOVE_2', 'MOVE_3', 'BACK_UP', 'TURN_LEFT', 'TURN_RIGHT', 'U_TURN', 'AGAIN',
    ]
    const cards = instructions.map((instruction) => new Card(instruction, instruction))
    const player = createTestPlayer({ deck: new Deck(cards) })
    player.drawHand()
    const dealt = presentCardsDealt('game', player.id, player.hand)

    expectTypeOf(dealt).toEqualTypeOf<CardsDealt>()
    expect(dealt.cards).toHaveLength(instructions.length)
    expect(dealt.cards.map((card) => card.instruction).sort()).toEqual([...instructions].sort())
    expect(dealt.cards).toEqual(player.hand.map((card) => ({ id: card.id, instruction: card.instruction })))
    expect(dealt.cards[0]).not.toBe(player.hand[0])
  })

  it.each([
    { instruction: 'MOVE_1' }, { instruction: 'MOVE_2' }, { instruction: 'MOVE_3' },
    { instruction: 'BACK_UP' }, { instruction: 'TURN_LEFT' }, { instruction: 'TURN_RIGHT' },
    { instruction: 'U_TURN' }, { instruction: 'AGAIN' },
  ] as const)('presents a resolved $instruction action', ({ instruction }) => {
    const { game, player } = createGameWithPlayer()
    const resolvedInstruction = instruction === 'AGAIN' ? undefined : instruction
    const action = {
      robotId: player.robot.id,
      card: new Card('card', instruction),
      resolvedInstruction,
      position: { x: Integer(4), y: Integer(5) },
      direction: Direction.SOUTH,
    }

    const resolved = presentRobotActionResolved(game.id, {
      playerId: player.id, registerIndex: 4, action, pushedRobots: [], reboots: [], roundConcluded: false, declaredWinner: null,
      programmingStarted: false,
    })

    expectTypeOf(resolved).toEqualTypeOf<RobotActionResolved>()
    expect(resolved).toEqual({
      gameId: game.id,
      registerIndex: 4,
      robotId: player.robot.id,
      playerId: player.id,
      instruction,
      resolvedInstruction: resolvedInstruction ?? null,
      pushedRobots: [],
      reboots: [],
      position: {
        coordinate: { x: 4, y: 5 },
        orientation: 'SOUTH',
      },
    })
  })
})
