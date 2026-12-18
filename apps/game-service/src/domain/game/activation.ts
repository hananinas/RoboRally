/*
 * Authors: 
 * Nathan Dane - s244832
 * Bence Gattyan - s204773
 */


import type { DecisionGroup, ResolvedInstruction } from '@robo-rally/game-events'
import type { Card } from '@/domain/game/Card'
import type { EnvironmentChanges, EnvironmentRobotState } from '@/domain/game/environment'
import type { PlayerId, RobotId } from '@/domain/game/ids'
import type { Direction, Position } from '@/domain/game/spatial'

export type RobotActionResult = Readonly<{
  robotId: RobotId
  card: Card
  resolvedInstruction: ResolvedInstruction | undefined
  position: Position
  direction: Direction
}>

// One robot rebooting during an action. fellAt can be just outside the board.
export type RebootResult = Readonly<{
  robotId: RobotId
  fellAt: Position
  landedAt: Position
  direction?: Direction
  cause?: 'WORM'
  clearance?: Readonly<{ robotId: RobotId; from: Position; to: Position; direction: Direction }>
}>

export type CardMovement = { reboots: RebootResult[]; beforeFall?: Position }

export type StagedReboot = { group: DecisionGroup; result: RebootResult }

export type PendingRebootAction = {
  step: ResolvedActivationStep
  startedAction?: StartedAction
  before: ReadonlyMap<RobotId, Readonly<{ position: Position; direction: Direction }>>
  reboots: StagedReboot[]
}

// What an operation changed about the game as a whole. declaredWinner is set by
// the one step that wins the game and programmingStarted by the one operation
// that deals the next hands, so callers act on them without polling.
export type GameProgress = Readonly<{
  roundConcluded: boolean
  declaredWinner: PlayerId | null
  programmingStarted: boolean
}>

export const NO_PROGRESS: GameProgress = Object.freeze({
  roundConcluded: false,
  declaredWinner: null,
  programmingStarted: false,
})

// One operation can report changes from several steps; the first winner stands.
export function mergeProgress(first: GameProgress, second: GameProgress): GameProgress {
  return {
    roundConcluded: first.roundConcluded || second.roundConcluded,
    declaredWinner: first.declaredWinner ?? second.declaredWinner,
    programmingStarted: first.programmingStarted || second.programmingStarted,
  }
}

export type NextActionResult = GameProgress & Readonly<{
  playerId: PlayerId
  registerIndex: number
  rebootsStaged?: true
  action: RobotActionResult
  pushedRobots: readonly Readonly<{
    robotId: RobotId
    position: Position
    direction: Direction
  }>[]
  // Every reboot the action caused, in the order it happened.
  reboots: readonly RebootResult[]
  // The acting player's energy after a Power Up; absent when energy did not change.
  energy?: number
}>

// One robot taking an energy cube; see Game.applyEnergy.
export type EnergyCollection = Readonly<{
  playerId: PlayerId
  position: Position
  source: 'TILE' | 'BANK'
  energy: number
}>

type ConveyorMovement = Extract<EnvironmentChanges, { kind: 'CONVEYORS' }>
type PanelMovement = Extract<EnvironmentChanges, { kind: 'PUSH_PANELS' }>
export type BoardMovement = ConveyorMovement | PanelMovement
export type EnergyChanges = Extract<EnvironmentChanges, { kind: 'ENERGY' }>
export type CheckpointChanges = Extract<EnvironmentChanges, { kind: 'CHECKPOINTS' }>
export type LaserChanges = Extract<EnvironmentChanges, { kind: 'LASERS' | 'ROBOT_LASERS' }>
export type AppliedEnvironmentChanges =
  | Exclude<EnvironmentChanges, BoardMovement | EnergyChanges>
  | ((Omit<ConveyorMovement, 'robots'> | Omit<PanelMovement, 'robots'>) & Readonly<{
      robots: readonly EnvironmentRobotState[]
      reboots: readonly RebootResult[]
    }>)
  | Readonly<{ kind: 'ENERGY'; energyCollected: readonly EnergyCollection[] }>

export type EnvironmentProgress = { stepIndex: number; rebooted?: Set<RobotId> }

export type EnvironmentStepResult = AppliedEnvironmentChanges & GameProgress
export type StartedAction = NextActionResult | Extract<EnvironmentStepResult, { reboots: unknown }>

export function isObservable(changes: AppliedEnvironmentChanges): boolean {
  switch (changes.kind) {
    case 'CONVEYORS':
    case 'PUSH_PANELS':
    case 'GEARS':
      return changes.robots.length > 0
    case 'LASERS':
    case 'ROBOT_LASERS':
      return changes.beams.length > 0
    case 'ENERGY':
      return changes.energyCollected.length > 0
    case 'CHECKPOINTS':
      return changes.checkpointProgress.length > 0
  }
}

export type ResolvedActivationStep =
  | Readonly<{ type: 'robot'; result: NextActionResult }>
  | Readonly<{ type: 'environment'; result: EnvironmentStepResult }>

export type ActivationStep = ResolvedActivationStep | Readonly<{ type: 'reboot'; result: GameProgress; startedAction?: StartedAction }>
