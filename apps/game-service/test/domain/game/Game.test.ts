import { resolveRobotAction } from '../../activationTestHelper.js'
import { describe, expect, it } from 'vitest'
import { Card, Deck, Direction, EmptyTile, PitTile } from '@/domain/game/index'
import { Integer } from '@/numbers'
import { createEmptyTileGrid, createTestBoard, createTestGame, createTestPlayerSnapshot } from '../../fixtures.ts'

const emptyViews = Array.from({ length: 5 }, () => ({ kind: 'empty' }))

function createGame() {
  const board = createTestBoard(createEmptyTileGrid(2, 2), { x: Integer(1), y: Integer(1), angle: Math.PI / 2 }, { x: Integer(0), y: Integer(1) }, [{ x: Integer(0), y: Integer(0) }])
  const deck: Card[] = [
    new Card('move-1', 'MOVE_1'),
    new Card('left-1', 'TURN_LEFT'),
    new Card('move-2', 'MOVE_1'),
    new Card('left-2', 'TURN_LEFT'),
    new Card('move-3', 'MOVE_1'),
    new Card('left-3', 'TURN_LEFT'),
  ]
  const placement = createTestPlayerSnapshot({ x: Integer(0), y: Integer(0) }, { direction: Direction.EAST, deck: new Deck(deck) })
  const game = createTestGame({ board, players: [placement] })
  const player = game.players[0]!
  return { board, robot: player.robot, player, deck, game }
}

describe('Game programming', () => {
  it('executes the additional card types from main in register order', () => {
    const board = createTestBoard(createEmptyTileGrid(15, 15), { x: Integer(7), y: Integer(0), angle: Math.PI / 2 }, { x: Integer(0), y: Integer(0) }, [{ x: Integer(5), y: Integer(5) }])
    const deck = [
      new Card('move-2', 'MOVE_2'),
      new Card('move-3', 'MOVE_3'),
      new Card('back-up', 'BACK_UP'),
      new Card('right', 'TURN_RIGHT'),
      new Card('u-turn', 'U_TURN'),
    ]
    const placement = createTestPlayerSnapshot({ x: Integer(5), y: Integer(5) }, { direction: Direction.EAST, deck: new Deck(deck) })
    const game = createTestGame({ board, players: [placement] })
    const player = game.players[0]!
    game.submitProgram(player.id, deck.map((card) => card.id))

    const actions = Array.from({ length: 5 }, () => resolveRobotAction(game))
    expect(actions.map(({ registerIndex, action }) => ({
      registerIndex,
      position: action.position,
      direction: action.direction,
    }))).toEqual([
      { registerIndex: 0, position: { x: 7, y: 5 }, direction: Direction.EAST },
      { registerIndex: 1, position: { x: 10, y: 5 }, direction: Direction.EAST },
      { registerIndex: 2, position: { x: 9, y: 5 }, direction: Direction.EAST },
      { registerIndex: 3, position: { x: 9, y: 5 }, direction: Direction.SOUTH },
      { registerIndex: 4, position: { x: 9, y: 5 }, direction: Direction.NORTH },
    ])
    expect(game.registerViewsFor(player.id)).toEqual(emptyViews)
    expect(game.lastActivePhase).toBe('upgrade')
  })

  it('starts in programming and deals its card supply to the player', () => {
    const { board, player, deck, game } = createGame()

    expect(game.board).toBe(board)
    expect(game.players).toEqual([player])
    expect(game.lastActivePhase).toBe('programming')
    expect(game.currentRegister).toBe(0)
    expect(player.hand).toHaveLength(deck.length)
    expect(player.hand).toEqual(expect.arrayContaining(deck))
    expect(player.registers.slots).toEqual([null, null, null, null, null])

    deck.pop()
    expect(player.hand).toHaveLength(6)
  })

  it('preserves the selected order and enters activation after a valid submission', () => {
    const { player, deck, game } = createGame()
    const program = [deck[5], deck[0], deck[3], deck[2], deck[1]]
    const programIds = program.map((card) => card.id)

    game.submitProgram(player.id, programIds)

    expect(player.registers.slots).toEqual(program)
    expect(game.lastActivePhase).toBe('activation')
    expect(game.currentRegister).toBe(0)
    expect(game.submitProgram(player.id, programIds)._unsafeUnwrapErr()).toBe('WRONG_PHASE')
  })

  it('rejects invalid submissions without changing the robot or game phase', () => {
    const { player, deck, game } = createGame()
    const validIds = deck.slice(0, 5).map((card) => card.id)

    expect(game.submitProgram('unknown', validIds)._unsafeUnwrapErr()).toBe('PLAYER_NOT_IN_GAME')
    expect(game.submitProgram(player.id, deck.slice(0, 4).map((card) => card.id))._unsafeUnwrapErr()).toBe('INVALID_PROGRAM')
    expect(game.submitProgram(player.id, [deck[0].id, deck[0].id, ...deck.slice(1, 4).map((card) => card.id)])._unsafeUnwrapErr()).toBe('INVALID_PROGRAM')
    expect(game.submitProgram(player.id, [...deck.slice(0, 4).map((card) => card.id), 'foreign'])._unsafeUnwrapErr()).toBe('INVALID_PROGRAM')

    expect(game.lastActivePhase).toBe('programming')
    expect(player.registers.slots).toEqual([null, null, null, null, null])
    game.submitProgram(player.id, validIds)
    expect(game.lastActivePhase).toBe('activation')
  })

  it('accepts an empty roster but requires unique players', () => {
    const { deck } = createGame()
    const start = { x: Integer(0), y: Integer(0) }
    const freshBoard = () => createTestBoard(
      createEmptyTileGrid(2, 2), { x: Integer(1), y: Integer(1), angle: Math.PI / 2 }, { x: Integer(0), y: Integer(1) }, [start],
    )
    const placement = createTestPlayerSnapshot(start, { direction: Direction.EAST, deck: new Deck(deck) })

    expect(createTestGame({ board: freshBoard(), players: [] }).players).toEqual([])
    expect(() => createTestGame({ board: freshBoard(), players: [placement, placement] })).toThrow(RangeError)
  })

  it('starts unpaused and toggles via pause/resume', () => {
    const { game } = createGame()
    expect(game.paused).toBe(false)
    game.pause()
    expect(game.paused).toBe(true)
    game.resume()
    expect(game.paused).toBe(false)
  })

  it('blocks program submission while paused without changing state', () => {
    const { player, deck, game } = createGame()
    const validIds = deck.slice(0, 5).map((card) => card.id)

    game.pause()
    expect(game.submitProgram(player.id, validIds)._unsafeUnwrapErr()).toBe('GAME_PAUSED')
    expect(game.lastActivePhase).toBe('programming')
    expect(player.registers.slots).toEqual([null, null, null, null, null])

    game.resume()
    game.submitProgram(player.id, validIds)
    expect(game.lastActivePhase).toBe('activation')
  })

  it('rejects an already-scheduled action once paused', () => {
    const { player, deck, game } = createGame()
    game.submitProgram(player.id, deck.slice(0, 5).map((card) => card.id))

    game.pause()
    expect(() => resolveRobotAction(game)).toThrow()
    expect(game.currentRegister).toBe(0)
  })

  it('blocks program submission once aborted, even over a pause', () => {
    const { player, deck, game } = createGame()
    const validIds = deck.slice(0, 5).map((card) => card.id)

    game.abort()
    expect(game.submitProgram(player.id, validIds)._unsafeUnwrapErr()).toBe('GAME_ABORTED')

    game.pause()
    expect(game.submitProgram(player.id, validIds)._unsafeUnwrapErr()).toBe('GAME_ABORTED')
  })
})

describe('Game construction', () => {
  it('stores the given name', () => {
    const named = createTestGame({
      board: createTestBoard(createEmptyTileGrid(2, 1), { x: Integer(0), y: Integer(0), angle: Math.PI / 2 }, { x: Integer(1), y: Integer(0) }),
      players: [],
      name: 'Shared game',
    })
    expect(named.name).toBe('Shared game')
  })
})

describe('Game roster validation', () => {
  it('rejects a roster whose robot starts on a pit', () => {
    const { deck } = createGame()
    const board = createTestBoard([[new EmptyTile(), new PitTile(), new EmptyTile()]], { x: Integer(2), y: Integer(0), angle: Math.PI / 2 }, { x: Integer(0), y: Integer(0) })
    const pit = { x: Integer(1), y: Integer(0) }
    const placement = createTestPlayerSnapshot(pit, { direction: Direction.EAST, deck: new Deck(deck) })

    expect(() => createTestGame({ board, players: [placement] }))
      .toThrow('Robots cannot be placed on pits')
  })

  it('rejects a roster holding fewer cards than a program needs', () => {
    const board = createTestBoard(createEmptyTileGrid(2, 2), { x: Integer(1), y: Integer(1), angle: Math.PI / 2 }, { x: Integer(0), y: Integer(1) }, [{ x: Integer(0), y: Integer(0) }])
    const short = createTestPlayerSnapshot({ x: Integer(0), y: Integer(0) }, {
      deck: new Deck([new Card('only', 'MOVE_1')]),
    })

    expect(() => createTestGame({ board, players: [short] })).toThrow(RangeError)
  })
})
