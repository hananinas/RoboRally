import type { EnvironmentStepResolved } from '@robo-rally/game-events'
import { describe, expect, it } from 'vitest'
import { rectangularBoard } from '../../../../../src/domain/game/board/testBoards.ts'
import { DEMO_ROBOTS } from '../../../../../src/domain/game/board/demoBoard.ts'
import {
  createRobotPlaybackState,
  PIT_FALL_DURATION_MS,
  PIT_RESPAWN_DURATION_MS,
  playbackPhases,
  robotPlaybackReducer,
  type ResolvedRobotAction,
  type Robot,
  type RobotPlaybackState,
} from '../../../../../src/domain/game/board/playback.ts'

const steps: readonly ResolvedRobotAction[] = [
  { gameId: 'demo', playerId: 'red-player', registerIndex: 0, pushedRobots: [], reboots: [], robotId: 'red', instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1', position: { coordinate: { x: 10, y: 6 }, orientation: 'NORTH' } },
  { gameId: 'demo', playerId: 'red-player', registerIndex: 1, pushedRobots: [], reboots: [], robotId: 'red', instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1', position: { coordinate: { x: 10, y: 5 }, orientation: 'NORTH' } },
  { gameId: 'demo', playerId: 'red-player', registerIndex: 2, pushedRobots: [], reboots: [], robotId: 'red', instruction: 'TURN_LEFT', resolvedInstruction: 'TURN_LEFT', position: { coordinate: { x: 10, y: 5 }, orientation: 'WEST' } },
  { gameId: 'demo', playerId: 'red-player', registerIndex: 3, pushedRobots: [], reboots: [], robotId: 'red', instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1', position: { coordinate: { x: 9, y: 5 }, orientation: 'WEST' } },
  { gameId: 'demo', playerId: 'red-player', registerIndex: 4, pushedRobots: [], reboots: [], robotId: 'red', instruction: 'TURN_LEFT', resolvedInstruction: 'TURN_LEFT', position: { coordinate: { x: 9, y: 5 }, orientation: 'SOUTH' } },
]

describe('robot playback', () => {
  const push: ResolvedRobotAction = {
    ...steps[0],
    position: { coordinate: { x: 10, y: 7 }, orientation: 'NORTH' },
    pushedRobots: [
      { robotId: 'blue', position: { coordinate: { x: 9, y: 6 }, orientation: 'WEST' } },
      { robotId: 'green', position: { coordinate: { x: 11, y: 6 }, orientation: 'SOUTH' } },
    ],
  }

  it('applies every pushed position together when its queued action starts', () => {
    let state = createRobotPlaybackState(DEMO_ROBOTS)
    state = robotPlaybackReducer(state, { type: 'enqueue', action: steps[0] })
    state = robotPlaybackReducer(state, { type: 'enqueue', action: push })
    expect(state.robots[0].position).toEqual(DEMO_ROBOTS[0].position)
    expect(state.robots[2].position).toEqual(DEMO_ROBOTS[2].position)

    state = robotPlaybackReducer(state, { type: 'complete' })

    expect(state.active).toBe(push)
    expect(state.robots.map((robot) => robot.position)).toEqual([
      push.pushedRobots[0].position, push.position, push.pushedRobots[1].position,
    ])
    expect(state.robots.map((robot) => robot.angle)).toEqual([-90, 0, 180])
    expect(state.pending).toEqual([])
  })

  it('keeps queued pushes to surviving robots when the acting robot leaves', () => {
    let state = createRobotPlaybackState(DEMO_ROBOTS)
    state = robotPlaybackReducer(state, { type: 'enqueue', action: steps[0] })
    state = robotPlaybackReducer(state, { type: 'enqueue', action: push })
    state = robotPlaybackReducer(state, { type: 'remove', robotId: 'red' })

    expect(state.active).toBe(push)
    expect(state.robots.map((robot) => robot.robotId)).toEqual(['blue', 'green'])
    expect(state.robots.map((robot) => robot.position)).toEqual(push.pushedRobots.map((robot) => robot.position))
  })

  it('previews the next visible card after a queued push by a departed robot', () => {
    const board = rectangularBoard(12, 9)
    const first: ResolvedRobotAction = {
      ...steps[0], robotId: 'green', handVersion: 1,
      position: { coordinate: { x: 11, y: 8 }, orientation: 'SOUTH' },
    }
    const pushedPosition = { coordinate: { x: 11, y: 7 }, orientation: 'NORTH' } as const
    const queuedPush: ResolvedRobotAction = {
      ...steps[1], robotId: 'blue', handVersion: 1,
      position: { coordinate: { x: 10, y: 7 }, orientation: 'EAST' },
      pushedRobots: [{ robotId: 'red', position: pushedPosition }],
    }
    const visible: ResolvedRobotAction = {
      ...steps[1], handVersion: 1, position: { coordinate: { x: 11, y: 6 }, orientation: 'NORTH' },
    }
    let state = createRobotPlaybackState(DEMO_ROBOTS)
    for (const action of [first, queuedPush, visible]) {
      state = robotPlaybackReducer(state, { type: 'enqueue', action, board })
    }
    state = robotPlaybackReducer(state, { type: 'remove', robotId: 'blue' })
    state = robotPlaybackReducer(state, { type: 'complete' })

    expect(state.active).toBe(queuedPush)
    expect(state.revealingRegister).toBe(false)
    expect(state.lastRegister).toEqual({ handVersion: 1, index: 0 })
    expect(state.robots.find((robot) => robot.robotId === 'red')?.position).toEqual(pushedPosition)

    state = robotPlaybackReducer(state, { type: 'advance' })
    expect(state.active).toBe(visible)
    expect(state.revealingRegister).toBe(true)
    expect(state.robots.find((robot) => robot.robotId === 'red')?.position).toEqual(pushedPosition)

    state = robotPlaybackReducer(state, { type: 'advance' })
    expect(state.robots.find((robot) => robot.robotId === 'red')?.position).toEqual(visible.position)
  })

  it('does not recreate a departed robot when a queued push starts', () => {
    let state = createRobotPlaybackState(DEMO_ROBOTS)
    state = robotPlaybackReducer(state, { type: 'enqueue', action: steps[0] })
    state = robotPlaybackReducer(state, { type: 'enqueue', action: push })
    state = robotPlaybackReducer(state, { type: 'remove', robotId: 'blue' })
    state = robotPlaybackReducer(state, { type: 'complete' })

    expect(state.robots.map((robot) => robot.robotId)).toEqual(['red', 'green'])
    expect(state.robots[1].position).toEqual(push.pushedRobots[1].position)
  })

  it('shows every received register result in order', () => {
    let state = createRobotPlaybackState(DEMO_ROBOTS)
    for (const action of steps) {
      state = robotPlaybackReducer(state, { type: 'enqueue', action })
    }

    expect(state.active).toEqual(steps[0])
    expect(state.pending.map((entry) => entry.action)).toEqual(steps.slice(1))
    for (const [index, step] of steps.entries()) {
      expect(state.robots.find((robot) => robot.robotId === 'red')?.position)
        .toEqual(step.position)
      expect(state.robots.find((robot) => robot.robotId === 'blue')?.position)
        .toEqual(DEMO_ROBOTS[0].position)
      state = robotPlaybackReducer(state, { type: 'complete' })
      expect(state.active).toEqual(steps[index + 1] ?? null)
    }
    expect(state.pending).toEqual([])
    expect(state.robots.find((robot) => robot.robotId === 'red')?.angle).toBe(-180)
  })

  it('plays different robots sharing a register without collapsing either action', () => {
    let state = createRobotPlaybackState(DEMO_ROBOTS)
    const blue = { ...steps[0], robotId: 'blue', position: { coordinate: { x: 8, y: 7 }, orientation: 'WEST' as const } }
    state = robotPlaybackReducer(state, { type: 'enqueue', action: steps[0] })
    state = robotPlaybackReducer(state, { type: 'enqueue', action: blue })
    expect(state.robots[0].position).toEqual(DEMO_ROBOTS[0].position)
    state = robotPlaybackReducer(state, { type: 'complete' })
    expect(state.active).toEqual(blue)
    expect(state.robots.find((robot) => robot.robotId === 'red')?.position).toEqual(steps[0].position)
    expect(state.robots.find((robot) => robot.robotId === 'blue')?.position).toEqual(blue.position)
    state = robotPlaybackReducer(state, { type: 'complete' })
    expect(state.active).toBeNull()
  })

  it('uses the server position and clears pending steps on a new snapshot', () => {
    let state = createRobotPlaybackState(DEMO_ROBOTS)
    state = robotPlaybackReducer(state, {
      type: 'enqueue',
      action: { ...steps[0], position: { coordinate: { x: 2, y: 3 }, orientation: 'NORTH' } },
    })
    state = robotPlaybackReducer(state, { type: 'enqueue', action: steps[1] })
    expect(state.robots.find((robot) => robot.robotId === 'red')?.position)
      .toEqual({ coordinate: { x: 2, y: 3 }, orientation: 'NORTH' })

    state = robotPlaybackReducer(state, { type: 'reset', robots: DEMO_ROBOTS })
    expect(state).toEqual(createRobotPlaybackState(DEMO_ROBOTS))
  })
})


describe('robot action timing', () => {
  const start = createRobotPlaybackState(DEMO_ROBOTS)

  it.each([
    [0, 150], [1, 350], [2, 525], [3, 700],
  ] as const)('times a Move 3 that travels %i tiles', (tiles, duration) => {
    const action: ResolvedRobotAction = {
      ...steps[0], instruction: 'MOVE_3', resolvedInstruction: 'MOVE_3',
      position: { coordinate: { x: 10, y: 7 - tiles }, orientation: 'NORTH' },
    }
    expect(robotPlaybackReducer(start, { type: 'enqueue', action }).durationMs).toBe(duration)
  })

  it.each([
    ['TURN_LEFT', 'WEST', 300], ['TURN_RIGHT', 'EAST', 300], ['U_TURN', 'SOUTH', 400],
  ] as const)('times %s from the resolved orientation', (instruction, orientation, duration) => {
    const action: ResolvedRobotAction = {
      ...steps[0], instruction, resolvedInstruction: instruction,
      position: { coordinate: { x: 10, y: 7 }, orientation },
    }
    expect(robotPlaybackReducer(start, { type: 'enqueue', action }).durationMs).toBe(duration)
  })

  it('times Again from the reproduced movement', () => {
    const action: ResolvedRobotAction = { ...steps[0], instruction: 'AGAIN', resolvedInstruction: 'MOVE_3' }
    expect(robotPlaybackReducer(start, { type: 'enqueue', action }).durationMs).toBe(350)
  })
})

describe('reboot playback', () => {
  const board = rectangularBoard(5, 5, { hole: [[2, 1], [2, 4]] })
  const start = { coordinate: { x: 2, y: 3 }, orientation: 'NORTH' as const }
  const reboot = { coordinate: { x: 0, y: 0 }, orientation: 'NORTH' as const }
  const move = (
    instruction: NonNullable<ResolvedRobotAction['resolvedInstruction']>, position: ResolvedRobotAction['position'] = reboot,
  ): ResolvedRobotAction => ({
    gameId: 'demo', playerId: 'red-player', registerIndex: 0, pushedRobots: [], robotId: 'red', instruction, resolvedInstruction: instruction, position,  reboots: []
  })
  // A move the server reports as ending in a reboot.
  const fall = (
    instruction: NonNullable<ResolvedRobotAction['resolvedInstruction']>,
    fellAt: { x: number; y: number },
    position: ResolvedRobotAction['position'] = reboot,
    robotId = 'red',
  ): ResolvedRobotAction => ({
    ...move(instruction, position), robotId, reboots: [{ robotId, fellAt, landedAt: position.coordinate }],
  })
  const startAt = (positions: Record<string, ResolvedRobotAction['position']>) =>
    (robotId: string) => positions[robotId]
  // Playback reads the position; the design and colour are only here to make a robot.
  const robotAt = (robotId: string, position: Robot['position'], colour = '#E55F5F'): Robot =>
    ({ robotId, robotDesignId: 'tank', colour, position })

  it('builds no phases when the server reports no reboot', () => {
    expect(playbackPhases(move('MOVE_2', { ...start, coordinate: { x: 2, y: 1 } }), startAt({ red: start }))).toEqual([])
    expect(playbackPhases(move('TURN_LEFT', { ...start, orientation: 'WEST' }), startAt({ red: start }))).toEqual([])
  })

  it('shows the fall even when the robot reboots on a tile it drove over', () => {
    // Test Map: MOVE_3 south from (13,1) falls into the pit at (13,4) and reboots at (13,2).
    const from = { coordinate: { x: 13, y: 1 }, orientation: 'SOUTH' as const }
    const landed = { coordinate: { x: 13, y: 2 }, orientation: 'SOUTH' as const }
    const action = fall('MOVE_3', { x: 13, y: 4 }, landed)
    expect(playbackPhases(action, startAt({ red: from })).map(({ kind, robots: [robot] }) => [kind, robot.robotId, robot.position])).toEqual([
      ['pit-enter', 'red', { coordinate: { x: 13, y: 4 }, orientation: 'SOUTH' }],
      ['pit-fall', 'red', { coordinate: { x: 13, y: 4 }, orientation: 'SOUTH' }],
      ['pit-respawn', 'red', landed],
    ])
  })

  it('drives off the board edge before falling', () => {
    const from = { coordinate: { x: 0, y: 1 }, orientation: 'WEST' as const }
    const landed = { coordinate: { x: 0, y: 2 }, orientation: 'WEST' as const }
    const phases = playbackPhases(fall('MOVE_1', { x: -1, y: 1 }, landed), startAt({ red: from }))
    expect(phases.map(({ kind, robots: [robot] }) => [kind, robot.position.coordinate])).toEqual([
      ['pit-enter', { x: -1, y: 1 }], ['pit-fall', { x: -1, y: 1 }], ['pit-respawn', { x: 0, y: 2 }],
    ])
  })

  // Nathan's multiplayer route: MOVE_3 east from (0,1) pushes blue from (1,1) into the pit at
  // (3,1). Blue reboots back on (1,1), so pushedRobots leaves it out; red follows it in.
  const pusherStart = { coordinate: { x: 0, y: 1 }, orientation: 'EAST' as const }
  const pushedStart = { coordinate: { x: 1, y: 1 }, orientation: 'NORTH' as const }
  const pushIntoPit: ResolvedRobotAction = {
    ...move('MOVE_3', { coordinate: { x: 4, y: 2 }, orientation: 'EAST' }),
    reboots: [
      { robotId: 'blue', fellAt: { x: 3, y: 1 }, landedAt: { x: 1, y: 1 } },
      { robotId: 'red', fellAt: { x: 3, y: 1 }, landedAt: { x: 4, y: 2 } },
    ],
  }
  const at = ({ x, y }: { x: number; y: number }) => `${x},${y}`

  it('plays each reboot in order on the robot that rebooted, even without a pushed state', () => {
    const phases = playbackPhases(pushIntoPit, startAt({ red: pusherStart, blue: pushedStart }))
    expect(phases.map(({ kind, robots: [robot], waiting }) => [
      kind, `${robot.robotId}@${at(robot.position.coordinate)}`, waiting.map((robot) => `${robot.robotId}@${at(robot.position.coordinate)}`),
    ])).toEqual([
      ['pit-enter', 'blue@3,1', ['red@0,1']],
      ['pit-fall', 'blue@3,1', ['red@2,1']],
      ['pit-respawn', 'blue@1,1', ['red@2,1']],
      ['pit-enter', 'red@3,1', []],
      ['pit-fall', 'red@3,1', []],
      ['pit-respawn', 'red@4,2', []],
    ])
    expect(phases[2].robots[0].position.orientation).toBe('NORTH')
  })

  it('starts the next push from the respawned robot’s pad', () => {
    const pose = (x: number) => ({ coordinate: { x, y: 1 }, orientation: 'EAST' as const })
    const robots = DEMO_ROBOTS.slice(0, 2).map((robot, index) => ({
      ...robot, robotId: index === 0 ? 'red' : 'blue', position: pose(index === 0 ? 0 : 4),
    }))
    let state = robotPlaybackReducer(createRobotPlaybackState(robots), {
      type: 'enqueue', board, action: { kind: 'REBOOT', stage: 'landing', robotId: 'blue', position: pose(2) },
    })
    expect(state.robots[1]).toMatchObject({ position: pose(2), phase: 'pit-respawn' })
    expect(state.robots[1].motion).toBeUndefined()
    state = robotPlaybackReducer(state, {
      type: 'enqueue', board, action: { ...move('MOVE_2', pose(2)), pushedRobots: [{ robotId: 'blue', position: pose(3) }] },
    })
    state = robotPlaybackReducer(state, { type: 'advance' })
    expect(state.robots.map(({ position, motion }) => [position.coordinate.x, motion?.durationMs, motion?.delayMs])).toEqual([
      [2, 525, 0],
      [3, 350, 175],
    ])
  })

  it('keeps the panel step active while the plate returns after a one-tile push', () => {
    const action: EnvironmentStepResolved = {
      kind: 'PUSH_PANELS', gameId: 'demo', registerIndex: 1, panels: [start.coordinate],
      robots: [{ robotId: 'red', position: { ...start, coordinate: { ...start.coordinate, x: start.coordinate.x + 1 } } }],
      reboots: [],
    }
    const state = robotPlaybackReducer(createRobotPlaybackState([{ ...DEMO_ROBOTS[0], robotId: 'red', position: start }]),
      { type: 'enqueue', board, action })
    expect(state.robots[0].motion?.durationMs).toBe(350)
    expect(state.durationMs).toBe(525)
  })

  it('vacates both origins before showing simultaneous conveyor falls', () => {
    const pose = (x: number, y: number) => ({ ...start, coordinate: { x, y } })
    const robots = DEMO_ROBOTS.map((robot, index) => ({ ...robot, position: pose(index + 1, 2) }))
    const action: EnvironmentStepResolved = {
      kind: 'CONVEYORS', gameId: 'demo',
      robots: [
        { robotId: robots[0].robotId, position: pose(1, 0) },
        { robotId: robots[1].robotId, position: pose(2, 0) },
        { robotId: robots[2].robotId, position: pose(2, 2) },
      ],
      reboots: [
        { robotId: robots[0].robotId, fellAt: { x: 1, y: 1 }, landedAt: { x: 1, y: 0 } },
        { robotId: robots[1].robotId, fellAt: { x: 2, y: 1 }, landedAt: { x: 2, y: 0 } },
      ],
    }
    let state = robotPlaybackReducer(createRobotPlaybackState(robots), { type: 'enqueue', action, board })
    const shown = () => state.robots.map(({ phase, position }) => [phase, position.coordinate])
    expect(shown()).toEqual([
      ['pit-enter', { x: 1, y: 1 }], ['pit-enter', { x: 2, y: 1 }], [undefined, { x: 2, y: 2 }],
    ])

    const followUp = { ...steps[0], robotId: robots[2].robotId }
    const queued = robotPlaybackReducer(state, { type: 'enqueue', action: followUp, board })
    const firstLeft = robotPlaybackReducer(queued, { type: 'remove', robotId: robots[0].robotId })
    expect(firstLeft.active).toBe(action)
    const bothLeft = robotPlaybackReducer(firstLeft, { type: 'remove', robotId: robots[1].robotId })
    expect(bothLeft.active).toBe(followUp)
    expect(bothLeft.phases).toEqual([])

    state = robotPlaybackReducer(state, { type: 'advance' })
    expect(state.robots.map(({ phase }) => phase)).toEqual(['pit-fall', 'pit-fall', undefined])
    state = robotPlaybackReducer(state, { type: 'advance' })
    expect(shown()).toEqual([
      ['pit-respawn', { x: 1, y: 0 }], ['pit-respawn', { x: 2, y: 0 }], [undefined, { x: 2, y: 2 }],
    ])
  })

  it('clears a pad in the pusher’s path before the pushed robot reappears', () => {
    const robots = [
      robotAt('red', pusherStart),
      robotAt('blue', pushedStart, '#5F8FE5'),
    ]
    let state = robotPlaybackReducer(createRobotPlaybackState(robots), { type: 'enqueue', action: pushIntoPit, board })
    const shown = () => state.robots.map(({ robotId, phase, position }) => `${robotId}:${phase ?? '-'}@${at(position.coordinate)}`)
    const steps = [shown()]
    for (let phase = 0; phase < 5; phase++) {
      state = robotPlaybackReducer(state, { type: 'advance' })
      steps.push(shown())
    }
    expect(steps).toEqual([
      ['red:-@0,1', 'blue:pit-enter@3,1'],
      ['red:-@2,1', 'blue:pit-fall@3,1'],
      ['red:-@2,1', 'blue:pit-respawn@1,1'],
      ['red:pit-enter@3,1', 'blue:-@1,1'],
      ['red:pit-fall@3,1', 'blue:-@1,1'],
      ['red:pit-respawn@4,2', 'blue:-@1,1'],
    ])
    state = robotPlaybackReducer(state, { type: 'advance' })
    expect(state.active).toBeNull()
    expect(shown()).toEqual(['red:-@4,2', 'blue:-@1,1'])
  })

  it('skips a reboot for a robot it cannot place', () => {
    expect(playbackPhases(fall('MOVE_2', { x: 2, y: 1 }), startAt({}))).toEqual([])
  })

  it('plays the move, fall and respawn before the action completes', () => {
    const robots = [robotAt('red', start), DEMO_ROBOTS[0]]
    const action = { ...fall('MOVE_2', { x: 2, y: 1 }),
      pushedRobots: [{ robotId: 'blue', position: { coordinate: { x: 2, y: 0 }, orientation: 'WEST' as const } }] }
    let state = createRobotPlaybackState(robots)
    state = robotPlaybackReducer(state, { type: 'enqueue', action, board })
    expect(state.active).toBe(action)
    expect(state.robots[0]).toMatchObject({ position: { ...start, coordinate: { x: 2, y: 1 } }, phase: 'pit-enter' })
    expect(state.robots[1]).toMatchObject({ position: action.pushedRobots[0].position })
    expect(state.robots[1].phase).toBeUndefined()

    state = robotPlaybackReducer(state, { type: 'advance' })
    expect(state.robots[0]).toMatchObject({ position: { coordinate: { x: 2, y: 1 } }, phase: 'pit-fall' })
    state = robotPlaybackReducer(state, { type: 'advance' })
    expect(state.robots[0]).toMatchObject({ position: action.position, angle: 0, phase: 'pit-respawn' })
    expect(state.active).toBe(action)

    state = robotPlaybackReducer(state, { type: 'advance' })
    expect(state.active).toBeNull()
    expect(state.robots[0]).toEqual({ ...robots[0], position: action.position, angle: 0 })
    expect(robotPlaybackReducer(state, { type: 'advance' })).toBe(state)
  })

  it('derives a queued fall from the position after earlier queued actions', () => {
    const robots = [robotAt('red', { ...start, coordinate: { x: 2, y: 4 } })]
    let state = createRobotPlaybackState(robots)
    state = robotPlaybackReducer(state, { type: 'enqueue', action: move('MOVE_1', { ...start, orientation: 'EAST' }), board })
    state = robotPlaybackReducer(state, { type: 'enqueue', action: fall('MOVE_2', { x: 4, y: 3 }), board })
    expect(state.pending.map((entry) => entry.phases[0]?.robots[0].position))
      .toEqual([{ coordinate: { x: 4, y: 3 }, orientation: 'EAST' }])
  })

  it('does not stall when completed mid sequence or without a board', () => {
    const robots = [robotAt('red', start)]
    let state = robotPlaybackReducer(createRobotPlaybackState(robots), { type: 'enqueue', action: fall('MOVE_2', { x: 2, y: 1 }), board })
    state = robotPlaybackReducer(state, { type: 'enqueue', action: move('TURN_LEFT'), board })
    state = robotPlaybackReducer(state, { type: 'complete' })
    expect(state.active).toMatchObject({ instruction: 'TURN_LEFT' })
    expect(state.phases).toEqual([])
    expect(state.robots[0].phase).toBeUndefined()
    expect(state.robots[0].position).toEqual(reboot)

    const instant = robotPlaybackReducer(createRobotPlaybackState(robots), { type: 'enqueue', action: fall('MOVE_2', { x: 2, y: 1 }) })
    expect(instant.phases).toEqual([])
    expect(instant.robots[0].position).toEqual(reboot)
    expect(robotPlaybackReducer(instant, { type: 'advance' }).active).toBeNull()
  })

  it('times each pit phase', () => {
    expect(playbackPhases(fall('MOVE_2', { x: 2, y: 1 }), startAt({ red: start })).map(({ kind, durationMs }) => [kind, durationMs])).toEqual([
      ['pit-enter', 525],
      ['pit-fall', PIT_FALL_DURATION_MS],
      ['pit-respawn', PIT_RESPAWN_DURATION_MS],
    ])
  })

  // Advances until nothing is active, recording the phase shown by each robot at every step.
  function playOut(state: RobotPlaybackState) {
    const shown: (readonly [string, string | undefined, string])[] = []
    let completions = 0
    for (let guard = 0; state.active && guard < 50; guard++) {
      for (const robot of state.robots) {
        shown.push([robot.robotId, robot.phase, `${robot.position.coordinate.x},${robot.position.coordinate.y}`])
      }
      const active = state.active
      state = robotPlaybackReducer(state, { type: 'advance' })
      if (state.active !== active) completions++
    }
    return { state, shown, completions }
  }

  it('plays two robots falling in one round one after the other', () => {
    const blueStart = { coordinate: { x: 1, y: 1 }, orientation: 'EAST' as const }
    const robots = [
      robotAt('red', start),
      robotAt('blue', blueStart, '#5F8FE5'),
    ]
    const blueReboot = { coordinate: { x: 4, y: 4 }, orientation: 'EAST' as const }
    let state = createRobotPlaybackState(robots)
    state = robotPlaybackReducer(state, { type: 'enqueue', action: fall('MOVE_2', { x: 2, y: 1 }), board })
    state = robotPlaybackReducer(state, { type: 'enqueue', action: fall('MOVE_2', { x: 2, y: 1 }, blueReboot, 'blue'), board })
    const { state: done, shown, completions } = playOut(state)

    expect(completions).toBe(2)
    expect(shown.filter(([, phase]) => phase).map(([robotId, phase]) => `${robotId}:${phase}`)).toEqual([
      'red:pit-enter', 'red:pit-fall', 'red:pit-respawn',
      'blue:pit-enter', 'blue:pit-fall', 'blue:pit-respawn',
    ])
    expect(shown).toContainEqual(['blue', 'pit-fall', '2,1'])
    expect(done.robots.map(({ position, phase }) => [position, phase])).toEqual([
      [reboot, undefined], [blueReboot, undefined],
    ])
  })

  it('plays back-to-back pit moves of one robot from its reboot position', () => {
    const robots = [robotAt('red', start)]
    const rebootSouth = { coordinate: { x: 2, y: 3 }, orientation: 'SOUTH' as const }
    const final = { coordinate: { x: 0, y: 0 }, orientation: 'SOUTH' as const }
    let state = createRobotPlaybackState(robots)
    state = robotPlaybackReducer(state, { type: 'enqueue', action: fall('MOVE_2', { x: 2, y: 1 }, rebootSouth), board })
    state = robotPlaybackReducer(state, { type: 'enqueue', action: fall('MOVE_1', { x: 2, y: 4 }, final), board })
    const { state: done, shown, completions } = playOut(state)

    expect(completions).toBe(2)
    expect(shown.map(([, phase, tile]) => `${phase}@${tile}`)).toEqual([
      'pit-enter@2,1', 'pit-fall@2,1', 'pit-respawn@2,3',
      'pit-enter@2,4', 'pit-fall@2,4', 'pit-respawn@0,0',
    ])
    expect(done.robots[0]).toMatchObject({ position: final, phase: undefined })
  })

  it('completes once when a fall is cut short by reset or the robot leaving', () => {
    const robots = [
      robotAt('red', start),
      DEMO_ROBOTS[0],
    ]
    let falling = createRobotPlaybackState(robots)
    falling = robotPlaybackReducer(falling, { type: 'enqueue', action: fall('MOVE_2', { x: 2, y: 1 }), board })
    falling = robotPlaybackReducer(falling, { type: 'enqueue', action: { ...steps[0], robotId: DEMO_ROBOTS[0].robotId }, board })
    falling = robotPlaybackReducer(falling, { type: 'advance' })
    expect(falling.robots[0].phase).toBe('pit-fall')

    const left = robotPlaybackReducer(falling, { type: 'remove', robotId: 'red' })
    expect(left.robots.map((robot) => robot.robotId)).toEqual([DEMO_ROBOTS[0].robotId])
    expect(left.active).toMatchObject({ robotId: DEMO_ROBOTS[0].robotId })
    expect(left.robots[0].phase).toBeUndefined()
    expect(playOut(left).completions).toBe(1)

    const reset = robotPlaybackReducer(falling, { type: 'reset', robots })
    expect(reset.active).toBeNull()
    expect(reset.robots.map(({ position, phase }) => [position, phase])).toEqual([
      [start, undefined], [DEMO_ROBOTS[0].position, undefined],
    ])
    expect(robotPlaybackReducer(reset, { type: 'advance' })).toBe(reset)
  })

  it.each(['LASERS', 'ROBOT_LASERS'] as const)('shows %s for a full move, then settles', (kind) => {
    const beams = [{ origin: { x: 1, y: 1 }, orientation: 'EAST', strength: 1, cells: 2, end: 'ROBOT', robotId: 'blue' }] as const
    const lasers = { gameId: 'demo', kind, beams } as const
    const state = robotPlaybackReducer(createRobotPlaybackState(DEMO_ROBOTS), { type: 'enqueue', action: lasers })
    expect(state.active).toEqual(lasers)
    expect(state.durationMs).toBe(700)
    expect(robotPlaybackReducer(state, { type: 'advance' }).active).toBeNull()
  })
})
