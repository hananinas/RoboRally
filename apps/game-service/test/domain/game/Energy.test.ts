import { playRobotAction, resolveRobotAction } from '../../activationTestHelper.js'
import { describe, expect, it } from 'vitest'
import { Card, Direction, EmptyTile, EnergyTile, type Tile } from '@/domain/game/index'
import { Deck } from '@/domain/game/Deck'
import { Game } from '@/domain/game/Game'
import { Integer } from '@/numbers'
import { createTestBoard, createTestGame, createTestPlayerSnapshot } from '../../fixtures.ts'

const at = (x: number, y = 1) => ({ x: Integer(x), y: Integer(y) })

// Row 1 is the race lane; the energy tiles sit wherever `lane` puts them.
function createGame(lane: readonly Tile[], starts: readonly { x: number; direction?: Direction }[] = [{ x: 0 }]) {
  const width = lane.length
  const board = createTestBoard([
    Array.from({ length: width }, () => new EmptyTile()),
    [...lane],
    Array.from({ length: width }, () => new EmptyTile()),
  ], { ...at(width - 1, 0), angle: 0 }, at(0, 2))
  const cards = {
    step: new Card('step', 'MOVE_1'),
    stepAgain: new Card('step-again', 'MOVE_1'),
    move2: new Card('move-2', 'MOVE_2'),
    left: new Card('left', 'TURN_LEFT'),
    leftAgain: new Card('left-again', 'TURN_LEFT'),
    right: new Card('right', 'TURN_RIGHT'),
    uturn: new Card('uturn', 'U_TURN'),
    uturnAgain: new Card('uturn-again', 'U_TURN'),
  }
  const snapshots = starts.map(({ x, direction = Direction.EAST }) =>
    createTestPlayerSnapshot(at(x), { direction, deck: new Deck(Object.values(cards)) }))
  const game = createTestGame({ board, players: snapshots })
  return { board, cards, game, players: game.players }
}

function lane(...energyAt: number[]): Tile[] {
  return Array.from({ length: 6 }, (_, x) => energyAt.includes(x) ? new EnergyTile() : new EmptyTile())
}

describe('energy tiles', () => {
  it('start the game holding a cube, and players start with the rulebook five energy', () => {
    const { board, game, players } = createGame(lane(1, 3))

    expect(board.energyTiles.map((position) => game.hasEnergyCube(position))).toEqual([true, true])
    expect(game.hasEnergyCube(at(2))).toBe(false)
    expect(players[0].energy).toBe(5)
  })

  it('give their cube to a robot that ends a register there, then stay empty', () => {
    const { cards: c, game, players: [player] } = createGame(lane(1))
    game.submitProgram(player.id, [c.step, c.left, c.right, c.uturn, c.stepAgain].map((card) => card.id))._unsafeUnwrap()

    resolveRobotAction(game)
    expect(player.energy).toBe(6)
    expect(game.hasEnergyCube(at(1))).toBe(false)

    // Registers 2 to 4 end on the now empty tile.
    for (let register = 1; register < 4; register++) resolveRobotAction(game)
    expect(player.energy).toBe(6)
  })

  it('report each robot that took a cube, with its new total, in the energy step', () => {
    const { cards: c, game, players } = createGame(lane(1, 4), [{ x: 0 }, { x: 3 }])
    for (const player of players) game.submitProgram(player.id, [c.step, c.left, c.right, c.uturn, c.stepAgain].map((card) => card.id))._unsafeUnwrap()
    for (const _player of players) game.executeNextStep()
    for (let pass = 0; pass < 4; pass++) game.executeNextStep()

    expect(game.executeNextStep()).toMatchObject({ type: 'environment', result: { kind: 'ROBOT_LASERS' } })

    expect(game.executeNextStep()).toEqual({
      type: 'environment', result: {
        kind: 'ENERGY', roundConcluded: false, declaredWinner: null, programmingStarted: false,
        energyCollected: [
          { playerId: players[0].id, position: at(1), source: 'TILE', energy: 6 },
          { playerId: players[1].id, position: at(4), source: 'TILE', energy: 6 },
        ],
      },
    })
  })

  it('give nothing to a robot that only passes over them', () => {
    const { cards: c, game, players: [player] } = createGame(lane(1))
    game.submitProgram(player.id, [c.move2, c.left, c.right, c.uturn, c.leftAgain].map((card) => card.id))._unsafeUnwrap()

    resolveRobotAction(game)

    expect(game.getRobotPosition(player.robot.id)).toEqual(at(2))
    expect(player.energy).toBe(5)
    expect(game.hasEnergyCube(at(1))).toBe(true)
  })

  it('give a cube from the bank to a robot ending the fifth register on an empty tile', () => {
    const { cards: c, game, players: [player] } = createGame(lane(1))
    game.submitProgram(player.id, [c.step, c.left, c.right, c.uturn, c.uturnAgain].map((card) => card.id))._unsafeUnwrap()
    for (let register = 0; register < 4; register++) resolveRobotAction(game)
    expect(player.energy).toBe(6)

    playRobotAction(game)
    const steps = []
    while (game.hasPendingEnvironment) steps.push(game.executeNextStep())

    expect(steps).toContainEqual({
      type: 'environment', result: expect.objectContaining({
        kind: 'ENERGY', energyCollected: [{ playerId: player.id, position: at(1), source: 'BANK', energy: 7 }],
      }),
    })
    expect(player.energy).toBe(7)
    expect(game.hasEnergyCube(at(1))).toBe(false)
  })

  it('give only the tile cube, not a bank cube as well, in the fifth register', () => {
    const { cards: c, game, players: [player] } = createGame(lane(4), [{ x: 3 }])
    // Four turns end facing east again, so register 5 steps onto the full tile.
    game.submitProgram(player.id, [c.left, c.right, c.uturn, c.uturnAgain, c.step].map((card) => card.id))._unsafeUnwrap()
    for (let register = 0; register < 4; register++) resolveRobotAction(game)
    expect(player.energy).toBe(5)

    resolveRobotAction(game)

    expect(game.getRobotPosition(player.robot.id)).toEqual(at(4))
    expect(player.energy).toBe(6)
    expect(game.hasEnergyCube(at(4))).toBe(false)
  })

  it('give the cube to a robot pushed onto them, since it ends the register there', () => {
    const { cards: c, game, players: [pusher, pushed] } = createGame(lane(2), [{ x: 0 }, { x: 1, direction: Direction.NORTH }])
    game.submitProgram(pusher.id, [c.step, c.left, c.right, c.uturn, c.leftAgain].map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(pushed.id, [c.left, c.right, c.uturn, c.uturnAgain, c.leftAgain].map((card) => card.id))._unsafeUnwrap()

    resolveRobotAction(game)
    resolveRobotAction(game)

    expect(game.getRobotPosition(pushed.robot.id)).toEqual(at(2))
    expect([pusher.energy, pushed.energy]).toEqual([5, 6])
  })

  it('come back from a snapshot as they were saved, with each player energy', () => {
    const { board, game, players: [player] } = createGame(lane(1, 3))
    const saved = { ...game.snapshot, energyCubes: [{ x: 3, y: 1 }] }

    const restored = Game.fromSnapshot({ id: 'restored', name: 'Restored', board, snapshot: {
      ...saved, players: [{ ...saved.players[0], energy: 8 }],
    } })

    expect([restored.hasEnergyCube(at(1)), restored.hasEnergyCube(at(3))]).toEqual([false, true])
    expect(restored.players[0]).toMatchObject({ id: player.id, energy: 8 })
    expect(restored.snapshot.energyCubes).toEqual([{ x: 3, y: 1 }])
  })

  it('refuse a snapshot that puts a cube where there is no energy tile', () => {
    const { board, game } = createGame(lane(1))

    expect(() => Game.fromSnapshot({ id: 'restored', name: 'Restored', board, snapshot: {
      ...game.snapshot, energyCubes: [{ x: 2, y: 1 }],
    } })).toThrow('Every energy cube must sit on an energy tile')
  })

  it('are recorded in the snapshot along with every player energy', () => {
    const { cards: c, game, players: [player] } = createGame(lane(1, 3))
    game.submitProgram(player.id, [c.step, c.left, c.right, c.uturn, c.leftAgain].map((card) => card.id))._unsafeUnwrap()
    while (game.requirePhase('activation').isOk()) resolveRobotAction(game)

    // One cube from the tile in register 1, one from the bank in register 5.
    expect(game.snapshot.energyCubes).toEqual([{ x: 3, y: 1 }])
    expect(game.snapshot.players[0].energy).toBe(7)
  })
})

describe('the Power Up card', () => {
  function createPowerUpGame() {
    const board = createTestBoard([
      Array.from({ length: 3 }, () => new EmptyTile()),
      Array.from({ length: 3 }, () => new EmptyTile()),
    ], { ...at(2, 0), angle: 0 }, at(0, 0))
    const cards = {
      powerUp: new Card('power-up', 'POWER_UP'),
      again: new Card('again', 'AGAIN'),
      left: new Card('left', 'TURN_LEFT'),
      right: new Card('right', 'TURN_RIGHT'),
      uturn: new Card('uturn', 'U_TURN'),
    }
    const snapshot = createTestPlayerSnapshot(at(1), { direction: Direction.EAST, deck: new Deck(Object.values(cards)) })
    const game = createTestGame({ board, players: [snapshot] })
    return { cards, game, player: game.players[0] }
  }

  it('gives the acting player one energy without moving the robot, and reports the new total', () => {
    const { cards: c, game, player } = createPowerUpGame()
    game.submitProgram(player.id, [c.powerUp, c.left, c.right, c.uturn, c.again].map((card) => card.id))._unsafeUnwrap()

    const result = resolveRobotAction(game)

    expect(result).toMatchObject({ action: { resolvedInstruction: 'POWER_UP', position: at(1), direction: Direction.EAST }, energy: 6 })
    expect(player.energy).toBe(6)
  })

  it('reports no energy for cards that do not change it', () => {
    const { cards: c, game, player } = createPowerUpGame()
    game.submitProgram(player.id, [c.left, c.powerUp, c.right, c.uturn, c.again].map((card) => card.id))._unsafeUnwrap()

    expect(resolveRobotAction(game)).not.toHaveProperty('energy')
  })

  it('gives one more energy when Again repeats it', () => {
    const { cards: c, game, player } = createPowerUpGame()
    game.submitProgram(player.id, [c.powerUp, c.again, c.left, c.right, c.uturn].map((card) => card.id))._unsafeUnwrap()

    resolveRobotAction(game)
    const repeated = resolveRobotAction(game)

    expect(repeated).toMatchObject({ action: { resolvedInstruction: 'POWER_UP' }, energy: 7 })
    expect(player.energy).toBe(7)
  })
})
