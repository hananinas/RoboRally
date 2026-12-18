import type { Instruction } from '@robo-rally/game-events'
import { describe, expect, it } from 'vitest'
import { Card, ConveyorTile, Deck, Direction, EmptyTile, GearTile, PitTile, PushPanelTile, type Game, type Tile } from '@/domain/game/index'
import { Integer } from '@/numbers'
import { playRobotAction, resolveEnvironment, submitRebootFacing } from '../../activationTestHelper.ts'
import { createTestBoard, createTestGame, createTestPlayerSnapshot } from '../../fixtures.ts'

const { NORTH, EAST, SOUTH, WEST } = Direction
const at = (x: number, y: number) => ({ x: Integer(x), y: Integer(y) })
const blueEast = () => new ConveyorTile(2, 'straight', EAST)

function startRegister(
  tiles: Tile[][],
  starts: readonly { x: number; y?: number; direction?: Direction; instruction?: Instruction }[],
  clearanceDirection = WEST,
) {
  const board = createTestBoard(tiles, { ...at(0, 0), angle: 0 }, { ...at(0, tiles.length - 1), clearanceDirection })
  const programs = starts.map(({ x, y = 1, direction = EAST, instruction = 'REPEAT_ROUTINE' }, playerIndex) => {
    const cards = Array.from({ length: 5 }, (_, i) => new Card(`card-${playerIndex}-${i}`, instruction))
    return { cards, snapshot: createTestPlayerSnapshot(at(x, y), { direction, deck: new Deck(cards) }) }
  })
  const game = createTestGame({ board, players: programs.map(({ snapshot }) => snapshot) })
  programs.forEach(({ cards }, playerIndex) => {
    game.submitProgram(game.players[playerIndex]!.id, cards.map(({ id }) => id))._unsafeUnwrap()
  })
  return { game, robots: game.players.map((player) => player.robot) }
}

function pass(game: Game) {
  let step = game.executeNextStep()
  while (step.type === 'reboot') {
    submitRebootFacing(game)._unsafeUnwrap()
    step = game.executeNextStep()
  }
  if (step.type !== 'environment' || step.result.kind !== 'CONVEYORS') throw new Error('Expected conveyor pass')
  return step.result
}

describe('conveyor activation', () => {
  it.each([1, 2] as const)('stops a speed-%i belt rider before an occupied floor tile', (speed) => {
    const { game, robots: [rider, blocker] } = startRegister([
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
      [new ConveyorTile(speed, 'straight', EAST), new EmptyTile(), new EmptyTile()],
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], [{ x: 0 }, { x: 1 }])

    playRobotAction(game)
    playRobotAction(game)

    for (let passIndex = 0; passIndex < 3; passIndex++) {
      expect(pass(game).robots).toEqual([])
      expect(game.getRobotPosition(rider.id)).toEqual(at(0, 1))
      expect(game.getRobotPosition(blocker.id)).toEqual(at(1, 1))
    }
  })

  it('carries a robot pushed onto blue and stops the follower at the occupied floor on pass two', () => {
    const { game, robots: [pusher, pushed] } = startRegister([
      [new EmptyTile(), new EmptyTile(), new EmptyTile(), new EmptyTile()],
      [new EmptyTile(), blueEast(), blueEast(), new EmptyTile()],
      [new EmptyTile(), new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], [{ x: 0, instruction: 'MOVE_1' }, { x: 1 }])
    expect(playRobotAction(game).pushedRobots).toEqual([
      { robotId: pushed.id, position: at(2, 1), direction: EAST },
    ])
    playRobotAction(game)
    expect(pass(game).robots).toEqual([
      { robotId: pusher.id, position: at(2, 1), direction: EAST },
      { robotId: pushed.id, position: at(3, 1), direction: EAST },
    ])
    expect(pass(game).robots).toEqual([])
    expect(game.getRobotPosition(pusher.id)).toEqual(at(2, 1))
    expect(game.getRobotPosition(pushed.id)).toEqual(at(3, 1))
  })

  it('keeps the first move and blocks both robots at a contested second move', () => {
    const { game, robots } = startRegister([
      [new EmptyTile(), new EmptyTile(), new EmptyTile(), new EmptyTile(), new EmptyTile()],
      [blueEast(), blueEast(), new ConveyorTile(2, 'left-right', NORTH),
        new ConveyorTile(2, 'straight', WEST), new ConveyorTile(2, 'straight', WEST)],
      [new EmptyTile(), new EmptyTile(), new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], [{ x: 0 }, { x: 4 }])
    for (const _robot of robots) playRobotAction(game)
    expect(pass(game).robots.map(({ position }) => position)).toEqual([at(1, 1), at(3, 1)])
    expect(pass(game).robots).toEqual([])
    expect(robots.map(({ id }) => game.getRobotPosition(id))).toEqual([at(1, 1), at(3, 1)])
  })

  it('keeps its facing from a straight belt, follows the curved exit, then rides green before gears', () => {
    const { game, robots: [robot] } = startRegister([
      [new EmptyTile(), new EmptyTile(), new ConveyorTile(1, 'straight', EAST), new GearTile('CLOCKWISE')],
      [new EmptyTile(), blueEast(), new ConveyorTile(2, 'from-left', NORTH), new EmptyTile()],
      [new EmptyTile(), new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], [{ x: 1, direction: SOUTH }])
    playRobotAction(game)
    expect(pass(game).robots).toEqual([{ robotId: robot.id, position: at(2, 1), direction: SOUTH }])
    expect(pass(game).robots).toEqual([{ robotId: robot.id, position: at(2, 0), direction: SOUTH }])
    expect(pass(game).robots).toEqual([{ robotId: robot.id, position: at(3, 0), direction: SOUTH }])
    expect(game.executeNextStep()).toMatchObject({ type: 'environment', result: {
      kind: 'GEARS', robots: [{ robotId: robot.id, position: at(3, 0), direction: WEST }],
    } })
  })

  it('waits for a facing choice when the second conveyor pass causes a reboot', () => {
    const { game, robots: [robot] } = startRegister([
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
      [blueEast(), blueEast(), new PitTile()],
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], [{ x: 0 }])
    playRobotAction(game)
    expect(pass(game).robots[0].position).toEqual(at(1, 1))
    expect(game.executeNextStep().type).toBe('reboot')
    const group = game.pendingDecisions!
    expect(group.decisions[0]).toMatchObject({ robotId: robot.id, fellAt: at(2, 1) })
    expect(game.robotSnapshot(robot).position).toEqual(at(2, 1))
    submitRebootFacing(game, group.playerId, 'WEST')._unsafeUnwrap()
    expect(pass(game)).toMatchObject({
      reboots: [{ robotId: robot.id, fellAt: at(2, 1), landedAt: at(0, 2), direction: WEST }],
      robots: [{ robotId: robot.id, position: at(0, 2), direction: WEST }],
    })
    expect(pass(game).robots).toEqual([])
    expect(resolveEnvironment(game)).toBe(true)
    expect(game.lastActivePhase).toBe('upgrade')
  })

  it.each([false, true])('assigns simultaneous reboots by fall square with reversed roster = %s', (reverse) => {
    const starts = [{ x: 0 }, { x: 2 }]
    const blueSouth = () => new ConveyorTile(2, 'straight', SOUTH)
    const { game, robots } = startRegister([
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
      [blueSouth(), new EmptyTile(), blueSouth()],
      [new PitTile(), new EmptyTile(), new PitTile()],
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], reverse ? starts.reverse() : starts)
    for (const _robot of robots) playRobotAction(game)
    const [left, right] = reverse ? [...robots].reverse() : robots
    expect(pass(game).reboots).toMatchObject([
      { robotId: left.id, fellAt: at(0, 2), landedAt: at(0, 3) },
      { robotId: right.id, fellAt: at(2, 2), landedAt: at(1, 3) },
    ])
  })

  it.each([1, 2] as const)('ends the ride when an occupied reboot tile sends a robot to a speed-%i belt', (speed) => {
    const { game, robots: [robot, other] } = startRegister([
      [new EmptyTile(), blueEast(), new PitTile()],
      [new ConveyorTile(speed, 'straight', EAST), new EmptyTile(), new EmptyTile()],
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], [{ x: 1, y: 0 }, { x: 0, y: 2 }])
    playRobotAction(game)
    playRobotAction(game)
    expect(pass(game).reboots).toMatchObject([{ robotId: robot.id, fellAt: at(2, 0), landedAt: at(0, 1) }])
    expect(pass(game).robots).toEqual([])
    expect(pass(game).robots).toEqual([])
    expect(game.getRobotPosition(robot.id)).toEqual(at(0, 1))
    resolveEnvironment(game)
    expect(playRobotAction(game).action.robotId).toBe(other.id)
    resolveEnvironment(game)
    expect(game.getRobotPosition(robot.id)).toEqual(at(1, 1))
  })

  it('exposes conveyor arrivals before clearing a robot that just reached the pad', () => {
    const { game, robots: [faller, blocker] } = startRegister([
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
      [new ConveyorTile(2, 'straight', SOUTH), blueEast(), new PitTile()],
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], [{ x: 1 }, { x: 0 }], EAST)
    playRobotAction(game)
    playRobotAction(game)

    expect(game.executeNextStep()).toMatchObject({
      type: 'reboot',
      startedAction: { kind: 'CONVEYORS', robots: [
        { robotId: faller.id, position: at(2, 1) },
        { robotId: blocker.id, position: at(0, 2) },
      ] },
    })
    expect(game.robotSnapshot(blocker).position).toEqual(at(0, 2))
    expect(submitRebootFacing(game)._unsafeUnwrap()?.clearance).toMatchObject({
      robotId: blocker.id, from: at(0, 2), to: at(1, 2),
    })
    expect(game.robotSnapshot(blocker).position).toEqual(at(1, 2))
  })

  it('publishes the blocker displacement even if the conveyor reboot chooser leaves', () => {
    const { game, robots: [faller, blocker] } = startRegister([
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
      [new EmptyTile(), blueEast(), new PitTile()],
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], [{ x: 1 }, { x: 0, y: 2 }], EAST)
    playRobotAction(game)
    playRobotAction(game)

    expect(game.executeNextStep().type).toBe('reboot')
    expect(game.pendingDecisions?.decisions[0]).toMatchObject({ robotId: faller.id })
    expect(game.robotSnapshot(blocker).position).toEqual(at(0, 2))
    game.removePlayer(game.pendingDecisions!.playerId)

    expect(pass(game)).toMatchObject({
      robots: [{ robotId: blocker.id, position: at(1, 2), direction: EAST }],
      reboots: [],
    })
    expect(game.robotSnapshot(blocker).position).toEqual(at(1, 2))
  })

  it('blocks a head-on swap and the robot behind it', () => {
    const { game, robots } = startRegister([
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
      [blueEast(), blueEast(), new ConveyorTile(2, 'straight', WEST)],
      [new EmptyTile(), new EmptyTile(), new EmptyTile()],
    ], [{ x: 0 }, { x: 1 }, { x: 2 }])
    for (const _robot of robots) playRobotAction(game)
    expect(pass(game).robots).toEqual([])
    expect(pass(game).robots).toEqual([])
  })

  it('advances a full loop together', () => {
    const { game, robots } = startRegister([
      [new EmptyTile(), new EmptyTile()],
      [new ConveyorTile(1, 'from-right', EAST), new ConveyorTile(1, 'from-right', SOUTH)],
      [new ConveyorTile(1, 'from-right', NORTH), new ConveyorTile(1, 'from-right', WEST)],
      [new EmptyTile(), new EmptyTile()],
    ], [{ x: 0 }, { x: 1 }, { x: 1, y: 2 }, { x: 0, y: 2 }])
    for (const _robot of robots) playRobotAction(game)
    expect(pass(game).robots).toEqual([])
    expect(pass(game).robots).toEqual([])
    expect(pass(game).robots.map(({ position, direction }) => ({ position, direction }))).toEqual([
      { position: at(1, 1), direction: SOUTH },
      { position: at(1, 2), direction: SOUTH },
      { position: at(0, 2), direction: SOUTH },
      { position: at(0, 1), direction: SOUTH },
    ])
  })
})

describe('push panels', () => {
  function runToPanels(row: Tile[], ...starts: number[]) {
    const floor = () => row.map(() => new EmptyTile())
    const { game, robots } = startRegister([floor(), row, floor()], starts.map((x) => ({ x, direction: NORTH })))
    for (const _robot of robots) playRobotAction(game)
    for (let i = 0; i < 3; i++) pass(game)
    return game
  }

  it('uses the printed register numbers without cascading to another panel', () => {
    const row = Array.from({ length: 3 }, () => new PushPanelTile(EAST, [2, 4]))
    const game = runToPanels(row, 0)
    const robot = game.players[0].robot
    for (const [index, x] of [0, 1, 1, 2, 2].entries()) {
      if (index > 0) playRobotAction(game)
      resolveEnvironment(game)
      expect(game.robotSnapshot(robot)).toMatchObject({ position: at(x, 1), direction: NORTH })
    }
  })

  it('pushes a conveyor arrival onto a gear before the gear turns', () => {
    const game = runToPanels([
      new ConveyorTile(1, 'straight', EAST), new PushPanelTile(EAST, [1]), new GearTile('CLOCKWISE'),
    ], 0)
    expect(game.executeNextStep().result).toMatchObject({
      kind: 'PUSH_PANELS', panels: [at(1, 1)], robots: [{ position: at(2, 1), direction: NORTH }],
    })
    expect(game.executeNextStep().result).toMatchObject({ kind: 'GEARS', robots: [{ direction: EAST }] })
  })

  it.each([
    { walls: [], expected: [1, 2] },
    { walls: [EAST], expected: [0, 1] },
  ])('moves the entire chain or none of it with walls $walls', ({ walls, expected }) => {
    const game = runToPanels([new PushPanelTile(EAST, [1]), new EmptyTile(walls), new EmptyTile()], 0, 1)
    game.executeNextStep()
    expect(game.players.map(({ robot }) => game.getRobotPosition(robot.id).x)).toEqual(expected)
  })

  it('cancels competing pushes into the same space', () => {
    const game = runToPanels([new PushPanelTile(EAST, [1]), new EmptyTile(), new PushPanelTile(WEST, [1])], 0, 2)
    expect(game.executeNextStep().result).toMatchObject({ kind: 'PUSH_PANELS', panels: [], robots: [] })
  })

  it('cancels pushes sharing a robot but still moves an independent chain', () => {
    const game = runToPanels([
      new PushPanelTile(EAST, [1]), new PushPanelTile(NORTH, [1]),
      new EmptyTile(), new EmptyTile(), new PushPanelTile(WEST, [1]),
    ], 0, 1, 4)
    expect(game.executeNextStep().result).toMatchObject({
      kind: 'PUSH_PANELS', panels: [at(4, 1)], robots: [{ position: at(3, 1) }],
    })
  })

  it('stages the push before a reboot decision and keeps the chosen facing', () => {
    const game = runToPanels([new PushPanelTile(EAST, [1]), new PitTile()], 0)
    expect(game.executeNextStep()).toMatchObject({
      type: 'reboot', startedAction: { kind: 'PUSH_PANELS', panels: [at(0, 1)], robots: [{ position: at(1, 1) }] },
    })
    submitRebootFacing(game, undefined, 'WEST')._unsafeUnwrap()
    expect(game.executeNextStep().result).toMatchObject({
      kind: 'PUSH_PANELS', reboots: [{ fellAt: at(1, 1), landedAt: at(0, 2), direction: WEST }],
    })
  })
})
