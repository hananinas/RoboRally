/*
 * Authors:
 * Eirik Sigurstein - s242338
 * Nathan Dane - s244832
 * Abid - s252729
 * Hanan Choudhary Hadayat- s253866
 * Pratha - s261483
 * Bence Gattyan - s204773
 */

import type {
  Card,
  DamageCounts,
  EnvironmentStepResolved,
  Orientation,
  PlayerId,
  PublicRegisters,
  Position,
  RobotDesignId,
  RobotActionResolved,
  RebootEffect,
} from '@robo-rally/game-events'
import type { BoardRenderModel } from './boardModel.ts'

export type { Orientation }
export type RobotPosition = Position
export type Robot = Readonly<{
  robotId: string
  robotDesignId: RobotDesignId
  colour: string
  position: RobotPosition
  playerId?: PlayerId
}>
export type ResolvedRobotAction = RobotActionResolved & Readonly<{
  // Program snapshot captured locally when this action is queued.
  handVersion?: number
  program?: readonly (Card | null)[]
  publicRegisters?: ReadonlyMap<PlayerId, PublicRegisters>
}>
type RebootAnimation = Readonly<{
  kind: 'REBOOT'
  robotId: string
  position: Position
}> & (
  | Readonly<{ stage: 'fall' }>
  | Readonly<{ stage: 'landing'; clearance?: RebootEffect['clearance'] }>
)
// A player's new energy total from outside activation, such as a used Recharge. It is queued
// like an action so that totals from earlier actions, still playing, cannot overwrite it.
export type EnergyUpdate = Readonly<{ kind: 'ENERGY_TOTAL'; playerId: PlayerId; energy: number; robots?: never }>
export type PlaybackResult = ResolvedRobotAction | EnvironmentStepResolved | RebootAnimation | EnergyUpdate

type PlacedRobot = Readonly<{ robotId: string; position: Position }>
// Robots in the same phase animate together. Waiting robots hold their listed positions.
export type PlaybackPhase = Readonly<{
  kind: string
  durationMs: number
  robots: readonly PlacedRobot[]
  waiting: readonly PlacedRobot[]
}>
export type DisplayRobot = Robot & Readonly<{
  angle: number
  phase?: string
  motion?: Readonly<{ durationMs: number; delayMs?: number; moveEasing?: string; turnDurationMs?: number }>
}>
export type PlaybackAction = Readonly<{
  action: PlaybackResult
  phases: readonly PlaybackPhase[]
  showRegister: boolean
  // Deck counts the service reported after this action. They show once it starts.
  damageCounts?: DamageCounts
}>

const FIRST_TILE_DURATION_MS = 350
// Return the plate in half the time of its one-tile push.
export const PANEL_DURATION_MS = FIRST_TILE_DURATION_MS * 1.5
const EXTRA_TILE_DURATION_MS = 175
const MAX_MOVE_TILES = 3
export const ROBOT_MOVE_DURATION_MS = FIRST_TILE_DURATION_MS + EXTRA_TILE_DURATION_MS * (MAX_MOVE_TILES - 1)
export const ROBOT_TURN_DURATION_MS = 300
export const PIT_FALL_DURATION_MS = 450
export const PIT_RESPAWN_DURATION_MS = 900
const CONVEYOR_MOVE_DURATION_MS = 600
export const REGISTER_REVEAL_DURATION_MS = 150
const NO_MOTION_DURATION_MS = 150
const U_TURN_DURATION_MS = 400
export const REDUCED_MOTION_DURATION_MS = 200

function moveDuration(tiles: number): number {
  return Math.min(ROBOT_MOVE_DURATION_MS, FIRST_TILE_DURATION_MS + EXTRA_TILE_DURATION_MS * (tiles - 1))
}

function tilesBetween(from: Position['coordinate'], to: Position['coordinate']): number {
  return Math.abs(to.x - from.x) + Math.abs(to.y - from.y)
}

export type RobotPlaybackState = Readonly<{
  robots: readonly DisplayRobot[]
  pending: readonly PlaybackAction[]
  active: PlaybackResult | null
  // Remaining reboot phases in playback order.
  phases: readonly PlaybackPhase[]
  revealingRegister: boolean
  lastRegister: Readonly<{ handVersion: number; index: number }> | null
  durationMs: number
  checkpoints: ReadonlyMap<PlayerId, number>
  energy: ReadonlyMap<PlayerId, number>
  // The local player's deck counts as of the action now playing.
  damageCounts: DamageCounts
  // Energy tiles, as "x,y", whose cube a robot has taken since the board was built.
  takenEnergyCubes: ReadonlySet<string>
}>

export type RobotPlaybackEvent =
  | Readonly<{ type: 'enqueue'; action: PlaybackResult; board?: BoardRenderModel | null }>
  // The deck counts after the last queued action, or at once when nothing is queued.
  | Readonly<{ type: 'damage'; counts: DamageCounts }>
  | Readonly<{ type: 'advance' }>
  | Readonly<{ type: 'complete' }>
  | Readonly<{ type: 'finish' }>
  | Readonly<{ type: 'reset'; robots: readonly Robot[] }>
  | Readonly<{ type: 'remove'; robotId: string }>

export const orientationAngle: Record<Orientation, number> = {
  NORTH: 0,
  EAST: 90,
  SOUTH: 180,
  WEST: -90,
}

function pitPhases(
  inPit: readonly PlacedRobot[],
  landed: readonly PlacedRobot[],
  entryDurationMs: number,
  waiting: readonly PlacedRobot[] = [],
  waitingAfterEntry = waiting,
): readonly PlaybackPhase[] {
  return [
    { kind: 'pit-enter', durationMs: entryDurationMs, robots: inPit, waiting },
    { kind: 'pit-fall', durationMs: PIT_FALL_DURATION_MS, robots: inPit, waiting: waitingAfterEntry },
    { kind: 'pit-respawn', durationMs: PIT_RESPAWN_DURATION_MS, robots: landed, waiting: waitingAfterEntry },
  ]
}

export function playbackPhases(
  action: ResolvedRobotAction | Extract<EnvironmentStepResolved, { reboots: unknown }>,
  startOf: (robotId: string) => Position | undefined,
): readonly PlaybackPhase[] {
  if (action.rebootsStaged) return []
  if ('kind' in action) {
    const arrivals = action.reboots.flatMap(({ robotId, fellAt, landedAt }) => {
      const start = startOf(robotId)
      return start ? [{
        inPit: { robotId, position: { ...start, coordinate: fellAt } },
        landed: { robotId, position: { ...start, coordinate: landedAt } },
      }] : []
    })
    return arrivals.length === 0 ? [] : pitPhases(
      arrivals.map(({ inPit }) => inPit),
      arrivals.map(({ landed }) => landed),
      CONVEYOR_MOVE_DURATION_MS,
    )
  }

  // Card reboots play in server order. The acting robot can approach a push or
  // clear the reboot tile while waiting for its own reboot.
  let actorPosition = stagedPushContact(action, startOf) ?? startOf(action.robotId)
  const phaseStartOf = (robotId: string) =>
    robotId === action.robotId ? actorPosition : startOf(robotId)
  return action.reboots.flatMap(({ robotId, fellAt, landedAt }, index) => {
    const start = phaseStartOf(robotId)
    if (!start) return []
    const laterReboots = action.reboots.slice(index + 1)
    const waiting = laterReboots.flatMap((later) => {
      const position = later.robotId === robotId ? undefined : phaseStartOf(later.robotId)
      return position ? [{ robotId: later.robotId, position }] : []
    })
    const actorFollows = robotId !== action.robotId && laterReboots.some((later) =>
      later.robotId === action.robotId && tilesBetween(later.fellAt, fellAt) === 0)
    const clearedPosition = actorFollows && actorPosition
      ? clearRespawnTile(actorPosition, fellAt, landedAt) : undefined
    const waitingAfterFall = clearedPosition
      ? waiting.map((robot) => robot.robotId === action.robotId ? { ...robot, position: clearedPosition } : robot)
      : waiting
    if (clearedPosition) actorPosition = clearedPosition

    const inPit = { robotId, position: { ...start, coordinate: fellAt } }
    const landed = { robotId, position: { ...start, coordinate: landedAt } }
    const tiles = tilesBetween(start.coordinate, fellAt)
    return pitPhases([inPit], [landed], tiles === 0 ? 0 : moveDuration(tiles), waiting, waitingAfterFall)
  })
}

function clearRespawnTile(
  actor: Position,
  fellAt: Position['coordinate'],
  landedAt: Position['coordinate'],
): Position | undefined {
  const { coordinate } = actor
  const distanceToPit = tilesBetween(coordinate, fellAt)
  const padToPit = tilesBetween(landedAt, fellAt)
  // Move past the pad during the fall, before the next approach would cross a respawned robot.
  if (padToPit <= 1 || tilesBetween(coordinate, landedAt) + padToPit !== distanceToPit) return
  const directionX = Math.sign(fellAt.x - coordinate.x)
  const directionY = Math.sign(fellAt.y - coordinate.y)
  if (Math.abs(directionX) + Math.abs(directionY) !== 1) return
  // The actor occupied the tile behind the pit after pushing the falling robot.
  return {
    ...actor,
    coordinate: { x: fellAt.x - directionX, y: fellAt.y - directionY },
  }
}

function stagedPushContact(
  action: ResolvedRobotAction,
  startOf: (robotId: string) => Position | undefined,
): Position | undefined {
  const [firstReboot] = action.reboots
  if (!firstReboot || firstReboot.robotId === action.robotId) return
  const actorReboot = action.reboots.find(({ robotId }) => robotId === action.robotId)
  if (!actorReboot || tilesBetween(firstReboot.fellAt, actorReboot.fellAt) !== 0) return

  const actor = startOf(action.robotId)
  const pushed = startOf(firstReboot.robotId)
  if (!actor || !pushed) return
  const { x, y } = actor.coordinate
  const directionX = Math.sign(pushed.coordinate.x - x)
  const directionY = Math.sign(pushed.coordinate.y - y)
  if (Math.abs(directionX) + Math.abs(directionY) !== 1) return

  const firstGap = tilesBetween(actor.coordinate, pushed.coordinate)
  const gap = [...action.reboots, ...action.pushedRobots].reduce((nearest, { robotId }) => {
    const position = startOf(robotId)
    if (!position) return nearest
    const offsetX = position.coordinate.x - x
    const offsetY = position.coordinate.y - y
    const distance = offsetX * directionX + offsetY * directionY
    const inPath = offsetX * directionY === offsetY * directionX
    return inPath && distance > 0 ? Math.min(nearest, distance) : nearest
  }, firstGap)
  if (gap === 1) return
  return {
    coordinate: { x: x + directionX * (gap - 1), y: y + directionY * (gap - 1) },
    orientation: actor.orientation,
  }
}

function stagedRebootPhases(action: RebootAnimation, from: Position): readonly PlaybackPhase[] {
  const { position, robotId } = action
  const landed = [{ robotId, position }]
  if (action.stage === 'fall') {
    const fall = { kind: 'pit-fall', durationMs: PIT_FALL_DURATION_MS, robots: landed, waiting: [] }
    return tilesBetween(from.coordinate, position.coordinate) === 0 ? [fall] : [
      { ...fall, kind: 'pit-enter', durationMs: moveDuration(tilesBetween(from.coordinate, position.coordinate)) }, fall,
    ]
  }
  const respawn = { kind: 'pit-respawn', durationMs: PIT_RESPAWN_DURATION_MS, robots: landed, waiting: [] }
  if (!action.clearance) return [respawn]
  return [{
    kind: 'pit-clearance', durationMs: FIRST_TILE_DURATION_MS,
    robots: [{ robotId, position: from }],
    waiting: [{ robotId: action.clearance.robotId, position: action.clearance.to }],
  }, respawn]
}

// Where the robot stands once every action already in playback has finished.
function settledPosition(state: RobotPlaybackState, robotId: string): Position | undefined {
  for (const { action } of [...state.pending].reverse()) {
    const position = affectedPosition(action, robotId)
    if (position) return position
  }
  return (state.active && affectedPosition(state.active, robotId)) ??
    state.robots.find((robot) => robot.robotId === robotId)?.position
}

export function createRobotPlaybackState(
  robots: readonly Robot[],
  progress: readonly { playerId: PlayerId; lastCheckpoint: number; energy?: number }[] = [],
  damageCounts: DamageCounts = { drawPile: 0, discardPile: 0 },
): RobotPlaybackState {
  return {
    robots: robots.map((robot) => ({
      ...robot,
      angle: orientationAngle[robot.position.orientation],
    })),
    pending: [],
    active: null,
    phases: [],
    revealingRegister: false,
    lastRegister: null,
    durationMs: 0,
    checkpoints: new Map(progress.map(({ playerId, lastCheckpoint }) => [playerId, lastCheckpoint])),
    energy: new Map(progress.map(({ playerId, energy }) => [playerId, energy ?? 0])),
    damageCounts,
    takenEnergyCubes: new Set(),
  }
}

function affectedPosition(action: PlaybackResult, robotId: string): Position | undefined {
  if ('kind' in action) {
    if (action.kind !== 'REBOOT') return action.robots?.find((robot) => robot.robotId === robotId)?.position
    if (action.robotId === robotId) return action.position
    if (action.stage === 'landing' && action.clearance?.robotId === robotId) return action.clearance.to
    return undefined
  }
  return robotId === action.robotId ? action.position
    : action.pushedRobots.find((pushed) => pushed.robotId === robotId)?.position
}

function turnDelta(angle: number, orientation: Orientation): number {
  return (((orientationAngle[orientation] - angle + 180) % 360 + 360) % 360) - 180
}

function placeRobot(robot: DisplayRobot, position: Position): DisplayRobot {
  return { ...robot, position, angle: robot.angle + turnDelta(robot.angle, position.orientation) }
}

function clearPhase(robot: DisplayRobot): DisplayRobot {
  return robot.phase === undefined || robot.phase === 'pit-waiting' ? robot : { ...robot, phase: undefined }
}

function hasPhaseRobot(phase: PlaybackPhase, robots: readonly DisplayRobot[]): boolean {
  return phase.robots.some(({ robotId }) => robots.some((robot) => robot.robotId === robotId))
}

function showPhase(robots: readonly DisplayRobot[], phase: PlaybackPhase): readonly DisplayRobot[] {
  return robots.map((robot) => {
    const moving = phase.robots.find(({ robotId }) => robotId === robot.robotId)
    if (moving) return { ...placeRobot(robot, moving.position), phase: phase.kind }
    const waiting = phase.waiting.find(({ robotId }) => robotId === robot.robotId)
    return waiting ? placeRobot(clearPhase(robot), waiting.position) : clearPhase(robot)
  })
}

function applyAction(
  robots: readonly DisplayRobot[],
  action: PlaybackResult,
  phase?: PlaybackPhase,
): readonly DisplayRobot[] {
  const placed = robots.map((robot) => {
    const position = affectedPosition(action, robot.robotId)
    if (position === undefined) return clearPhase(robot)
    const waiting = !phase && 'kind' in action && action.kind === 'REBOOT' && action.stage === 'fall'
    return placeRobot({ ...robot, phase: waiting ? 'pit-waiting' : undefined }, position)
  })
  return phase ? showPhase(placed, phase) : placed
}

function timeMotion(
  before: readonly DisplayRobot[],
  placed: readonly DisplayRobot[],
  phase?: PlaybackPhase,
  action?: PlaybackResult,
): Pick<RobotPlaybackState, 'robots' | 'durationMs'> {
  if (phase?.kind === 'pit-respawn') {
    return { robots: placed.map((robot) => ({ ...robot, motion: undefined })), durationMs: phase.durationMs }
  }
  const actorId = action && !('kind' in action) ? action.robotId : undefined
  const conveyor = action && 'kind' in action && action.kind === 'CONVEYORS'
  const distances = placed.map(({ position }, index) =>
    tilesBetween(before[index].position.coordinate, position.coordinate))
  const actorTiles = distances[before.findIndex(({ robotId }) => robotId === actorId)] ?? 0
  const actorDuration = actorTiles > 0 ? moveDuration(actorTiles) : 0
  const stagedApproach = phase?.waiting.some(({ robotId }) => robotId === actorId)
  // A push covers the remaining tiles together. The difference in travel distance is
  // the approach to contact. Give those early tiles the same speed for the whole chain.
  const staggeredPush = !stagedApproach && actorTiles <= MAX_MOVE_TILES &&
    distances.some((tiles) => tiles > 0 && tiles < actorTiles)
  const lasers = action && 'beams' in action
  const pushing = action && 'kind' in action && action.kind === 'PUSH_PANELS' && !action.rebootsStaged
  let durationMs = pushing ? PANEL_DURATION_MS : conveyor ? CONVEYOR_MOVE_DURATION_MS
    : lasers ? ROBOT_MOVE_DURATION_MS
    : phase?.kind === 'pit-enter' ? 0 : phase?.durationMs ?? NO_MOTION_DURATION_MS
  const robots = placed.map((robot, index): DisplayRobot => {
    const tiles = distances[index]
    const degrees = Math.abs(turnDelta(before[index].angle, robot.position.orientation))
    const turnDuration = degrees === 180 && !conveyor ? U_TURN_DURATION_MS
      : degrees > 0 ? ROBOT_TURN_DURATION_MS : 0
    const duration = tiles > 0 ? (conveyor ? CONVEYOR_MOVE_DURATION_MS : moveDuration(tiles)) : turnDuration
    if (duration === 0) return robot.motion ? { ...robot, motion: undefined } : robot

    const sharesPush = staggeredPush && tiles > 0 && tiles <= actorTiles
    const delayMs = sharesPush ? actorDuration - duration
      : stagedApproach && tiles > 0 && robot.robotId !== actorId ? actorDuration : 0
    const moveEasing = sharesPush ? pushEasing(tiles, duration) : undefined
    const turnDurationMs = conveyor && turnDuration > 0 ? turnDuration : undefined
    durationMs = Math.max(durationMs, delayMs + duration)
    return { ...robot, motion: { durationMs: duration, delayMs, moveEasing, turnDurationMs } }
  })
  return { robots, durationMs }
}

function pushEasing(tiles: number, durationMs: number): string {
  if (tiles === 1) return 'linear'
  const earlyDistance = (tiles - 1) / tiles
  const earlyTime = (durationMs - FIRST_TILE_DURATION_MS) / durationMs * 100
  return `linear(0, ${earlyDistance} ${earlyTime}%, 1)`
}

function startAction(state: RobotPlaybackState, action: PlaybackResult): RobotPlaybackState {
  const phase = state.phases[0]
  const placed = applyAction(state.robots, action, phase)
  return { ...state, revealingRegister: false, ...timeMotion(state.robots, placed, phase, action) }
}

function startNext(state: RobotPlaybackState): RobotPlaybackState {
  const checkpoints = new Map(state.checkpoints)
  const energy = new Map(state.energy)
  const takenEnergyCubes = new Set(state.takenEnergyCubes)
  let damageCounts = state.damageCounts
  for (const [index, { action, phases, showRegister, damageCounts: damaged }] of state.pending.entries()) {
    // Counts follow even an entry that is skipped below.
    if (damaged) damageCounts = damaged
    if ('kind' in action && action.kind === 'CHECKPOINTS') {
      for (const { playerId, lastCheckpoint } of action.checkpointProgress) {
        if (lastCheckpoint > (checkpoints.get(playerId) ?? 0)) checkpoints.set(playerId, lastCheckpoint)
      }
      continue
    }
    if ('kind' in action && action.kind === 'ENERGY_TOTAL') {
      energy.set(action.playerId, action.energy)
      continue
    }
    if ('kind' in action && action.kind === 'ENERGY') {
      for (const { playerId, position, source, energy: total } of action.energyCollected) {
        energy.set(playerId, total)
        if (source === 'TILE') takenEnergyCubes.add(`${position.x},${position.y}`)
      }
      continue
    }
    // A Power Up shows its energy as its card plays.
    if (!('kind' in action) && action.energy !== undefined) {
      energy.set(action.playerId, action.energy)
    }
    const livePhases = phases.filter((phase) => hasPhaseRobot(phase, state.robots))
    const showsBeams = 'beams' in action && action.beams.length > 0
    if (livePhases.length === 0 && !showsBeams && !state.robots.some(({ robotId }) => affectedPosition(action, robotId))) continue
    const register = 'kind' in action || action.rebootsStaged || action.handVersion === undefined ||
      !state.robots.some((robot) => robot.robotId === action.robotId)
      ? null : { handVersion: action.handVersion, index: action.registerIndex }
    const next = startAction({
      ...state,
      pending: state.pending.slice(index + 1),
      active: action,
      phases: livePhases,
      lastRegister: register ?? state.lastRegister,
      checkpoints,
      energy,
      damageCounts,
      takenEnergyCubes,
    }, action)
    // A card with no motion already gets a short hold of its own.
    const revealingRegister = showRegister && register !== null &&
      (livePhases.length > 0 || next.durationMs > NO_MOTION_DURATION_MS) &&
      (register.handVersion !== state.lastRegister?.handVersion || register.index !== state.lastRegister?.index)
    return revealingRegister
      ? { ...next, revealingRegister, robots: state.robots.map(clearPhase) }
      : next
  }
  return {
    ...state,
    robots: state.robots.map((robot) => ({ ...clearPhase(robot), motion: undefined })),
    pending: [],
    active: null,
    phases: [],
    revealingRegister: false,
    durationMs: 0,
    checkpoints,
    energy,
    damageCounts,
    takenEnergyCubes,
  }
}

function complete(state: RobotPlaybackState): RobotPlaybackState {
  if (!state.active) return state
  return startNext({ ...state, robots: applyAction(state.robots, state.active) })
}

// Shows the next phase, or completes the action once its phases are exhausted.
function advance(state: RobotPlaybackState): RobotPlaybackState {
  if (!state.active) return state
  if (state.revealingRegister) return startAction(state, state.active)
  const phases = state.phases.slice(1).filter((phase) => hasPhaseRobot(phase, state.robots))
  const [next] = phases
  if (!next) return 'kind' in state.active && state.active.kind === 'REBOOT' ? complete(state) : startNext(state)
  const placed = showPhase(state.robots, next)
  return {
    ...state,
    phases,
    ...timeMotion(state.robots, placed, next),
  }
}

export function robotPlaybackReducer(
  state: RobotPlaybackState,
  event: RobotPlaybackEvent,
): RobotPlaybackState {
  if (event.type === 'reset') return createRobotPlaybackState(event.robots)
  if (event.type === 'remove') {
    const robots = state.robots.filter((robot) => robot.robotId !== event.robotId)
    const phases = state.revealingRegister ? state.phases.filter((phase) => hasPhaseRobot(phase, robots)) : state.phases
    const next = { ...state, robots, phases }
    const [phase] = state.phases
    if (phase && !state.revealingRegister) return hasPhaseRobot(phase, robots) ? next : advance(next)
    return phases.length === 0 && state.active && !('kind' in state.active) && state.active.robotId === event.robotId &&
      !state.active.pushedRobots.some(({ robotId }) => next.robots.some((robot) => robot.robotId === robotId))
      ? startNext(next) : next
  }
  if (event.type === 'complete') return complete(state)
  if (event.type === 'finish') {
    while (state.active) state = complete(state)
    return state
  }
  if (event.type === 'advance') return advance(state)
  if (event.type === 'damage') {
    const last = state.pending.at(-1)
    return last
      ? { ...state, pending: [...state.pending.slice(0, -1), { ...last, damageCounts: event.counts }] }
      : { ...state, damageCounts: event.counts }
  }
  const action = event.action
  const start = 'kind' in action && action.kind === 'REBOOT'
    ? settledPosition(state, action.robotId) : undefined
  const entry: PlaybackAction = {
    action,
    showRegister: Boolean(event.board),
    // Without a board on screen (or with reduced motion) the action jumps to its result.
    phases: !event.board ? [] : 'reboots' in action
      ? playbackPhases(action, (robotId) => settledPosition(state, robotId))
      : 'kind' in action && action.kind === 'REBOOT' && start ? stagedRebootPhases(action, start) : [],
  }
  const queued = { ...state, pending: [...state.pending, entry] }
  return state.active ? queued : startNext(queued)
}
