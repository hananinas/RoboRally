import { playRobotAction, resolveRobotAction } from '../../activationTestHelper.js'
import { describe, expect, it } from 'vitest'
import { Card, Direction, EmptyTile, EnergySpaceTile, type Tile } from '@/domain/game/index'
import { Deck } from '@/domain/game/Deck'
import { Integer } from '@/numbers'
import { createTestBoard, createTestGame, createTestPlacement, instructionsOf } from '../../fixtures.ts'

const at = (x: number, y = 1) => ({ x: Integer(x), y: Integer(y) })

// Row 1 is the race lane; the energy spaces sit wherever `lane` puts them.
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
  const placements = starts.map(({ x, direction = Direction.EAST }) =>
    createTestPlacement(at(x), { direction, deck: new Deck(Object.values(cards)) }))
  const players = placements.map(({ player }) => player)
  const game = createTestGame({ board, players: placements, deck: instructionsOf(Object.values(cards)) })
  return { board, cards, game, players }
}

function lane(...energyAt: number[]): Tile[] {
  return Array.from({ length: 6 }, (_, x) => energyAt.includes(x) ? new EnergySpaceTile() : new EmptyTile())
}

describe('energy spaces', () => {
  it('start the game holding a cube, and players start with no energy', () => {
    const { board, game, players } = createGame(lane(1, 3))

    expect(board.energySpaces.map((position) => game.hasEnergyCube(position))).toEqual([true, true])
    expect(game.hasEnergyCube(at(2))).toBe(false)
    expect(players[0].energy).toBe(0)
  })

  it('give their cube to a robot that ends a register there, then stay empty', () => {
    const { cards: c, game, players: [player] } = createGame(lane(1))
    game.submitProgram(player.id, [c.step, c.left, c.right, c.uturn, c.stepAgain].map((card) => card.id))._unsafeUnwrap()

    resolveRobotAction(game)
    expect(player.energy).toBe(1)
    expect(game.hasEnergyCube(at(1))).toBe(false)

    // Registers 2 to 4 end on the now empty space.
    for (let register = 1; register < 4; register++) resolveRobotAction(game)
    expect(player.energy).toBe(1)
  })

  it('report each robot that took a cube, with its new total, in the energy step', () => {
    const { cards: c, game, players } = createGame(lane(1, 4), [{ x: 0 }, { x: 3 }])
    for (const player of players) game.submitProgram(player.id, [c.step, c.left, c.right, c.uturn, c.stepAgain].map((card) => card.id))._unsafeUnwrap()
    for (const _player of players) game.executeNextStep()
    for (let pass = 0; pass < 4; pass++) game.executeNextStep()

    expect(game.executeNextStep()).toEqual({
      type: 'environment', result: {
        kind: 'ENERGY', roundConcluded: false, declaredWinner: null, programmingStarted: false,
        energyCollected: [
          { playerId: players[0].id, position: at(1), source: 'SPACE', energy: 1 },
          { playerId: players[1].id, position: at(4), source: 'SPACE', energy: 1 },
        ],
      },
    })
  })

  it('give nothing to a robot that only passes over them', () => {
    const { cards: c, game, players: [player] } = createGame(lane(1))
    game.submitProgram(player.id, [c.move2, c.left, c.right, c.uturn, c.leftAgain].map((card) => card.id))._unsafeUnwrap()

    resolveRobotAction(game)

    expect(game.getRobotPosition(player.robot.id)).toEqual(at(2))
    expect(player.energy).toBe(0)
    expect(game.hasEnergyCube(at(1))).toBe(true)
  })

  it('give a cube from the bank to a robot ending the fifth register on an empty space', () => {
    const { cards: c, game, players: [player] } = createGame(lane(1))
    game.submitProgram(player.id, [c.step, c.left, c.right, c.uturn, c.uturnAgain].map((card) => card.id))._unsafeUnwrap()
    for (let register = 0; register < 4; register++) resolveRobotAction(game)
    expect(player.energy).toBe(1)

    playRobotAction(game)
    const steps = []
    while (game.hasPendingEnvironment) steps.push(game.executeNextStep())

    expect(steps).toContainEqual({
      type: 'environment', result: expect.objectContaining({
        kind: 'ENERGY', energyCollected: [{ playerId: player.id, position: at(1), source: 'BANK', energy: 2 }],
      }),
    })
    expect(player.energy).toBe(2)
    expect(game.hasEnergyCube(at(1))).toBe(false)
  })

  it('give only the space cube, not a bank cube as well, in the fifth register', () => {
    const { cards: c, game, players: [player] } = createGame(lane(4), [{ x: 3 }])
    // Four turns end facing east again, so register 5 steps onto the full space.
    game.submitProgram(player.id, [c.left, c.right, c.uturn, c.uturnAgain, c.step].map((card) => card.id))._unsafeUnwrap()
    for (let register = 0; register < 4; register++) resolveRobotAction(game)
    expect(player.energy).toBe(0)

    resolveRobotAction(game)

    expect(game.getRobotPosition(player.robot.id)).toEqual(at(4))
    expect(player.energy).toBe(1)
    expect(game.hasEnergyCube(at(4))).toBe(false)
  })

  it('give the cube to a robot pushed onto them, since it ends the register there', () => {
    const { cards: c, game, players: [pusher, pushed] } = createGame(lane(2), [{ x: 0 }, { x: 1, direction: Direction.NORTH }])
    game.submitProgram(pusher.id, [c.step, c.left, c.right, c.uturn, c.leftAgain].map((card) => card.id))._unsafeUnwrap()
    game.submitProgram(pushed.id, [c.left, c.right, c.uturn, c.uturnAgain, c.leftAgain].map((card) => card.id))._unsafeUnwrap()

    resolveRobotAction(game)
    resolveRobotAction(game)

    expect(game.getRobotPosition(pushed.robot.id)).toEqual(at(2))
    expect([pusher.energy, pushed.energy]).toEqual([0, 1])
  })

  it('are recorded in the snapshot along with every player energy', () => {
    const { cards: c, game, players: [player] } = createGame(lane(1, 3))
    game.submitProgram(player.id, [c.step, c.left, c.right, c.uturn, c.leftAgain].map((card) => card.id))._unsafeUnwrap()
    while (game.requirePhase('activation').isOk()) resolveRobotAction(game)

    // One cube from the space in register 1, one from the bank in register 5.
    expect(game.snapshot.energyCubes).toEqual([{ x: 3, y: 1 }])
    expect(game.snapshot.players[0].energy).toBe(2)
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
    const placement = createTestPlacement(at(1), { direction: Direction.EAST, deck: new Deck(Object.values(cards)) })
    const game = createTestGame({ board, players: [placement], deck: instructionsOf(Object.values(cards)) })
    return { cards, game, player: placement.player }
  }

  it('gives the acting player one energy without moving the robot, and reports the new total', () => {
    const { cards: c, game, player } = createPowerUpGame()
    game.submitProgram(player.id, [c.powerUp, c.left, c.right, c.uturn, c.again].map((card) => card.id))._unsafeUnwrap()

    const result = resolveRobotAction(game)

    expect(result).toMatchObject({ action: { resolvedInstruction: 'POWER_UP', position: at(1), direction: Direction.EAST }, energy: 1 })
    expect(player.energy).toBe(1)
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

    expect(repeated).toMatchObject({ action: { resolvedInstruction: 'POWER_UP' }, energy: 2 })
    expect(player.energy).toBe(2)
  })
})
