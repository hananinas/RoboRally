/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 * Nathan Dane - s244832
 * Malte Janssen - s254294
 * Pratha - s261483
 * Hanan Choudhary Hadayat- s253866
 * Eirik Sigurstein - s242338
 * Charlie Goddard - s245415
 */

import type { DamageInstruction, Instruction, ResolvedInstruction } from './instructions.js'
import type { RobotDesignId } from './lobby.js'
import type { UpgradeCard, UpgradeShop } from './upgrades.js'
import type { VoteProposal } from './vote.js'

export type { UpdateRegisters } from './updateRegisters.js'

export type GameId = string
export type PlayerId = string
export type RobotId = string
export type CardId = string
export type UserId = string

export type User = Readonly<{
  userId: UserId
  username: string
}>

export type ClockResult =
  | Readonly<{ outcome: 'CLOCK'; serverTime: number }>
  | Readonly<{ outcome: 'INVALID_REQUEST' | 'INTERNAL_ERROR' }>

export type PlayerAssignment = Readonly<{
  gameId: GameId
  playerId: PlayerId
  robotId: RobotId
}>

export type Card = Readonly<{
  id: CardId
  instruction: Instruction
}>

export type PrivateProgram = readonly [Card | null, Card | null, Card | null, Card | null, Card | null]

export const ORIENTATIONS = ['NORTH', 'EAST', 'SOUTH', 'WEST'] as const

export type Orientation = typeof ORIENTATIONS[number]

export type Coordinate = Readonly<{
  x: number
  y: number
}>

export type Position = Readonly<{
  coordinate: Coordinate
  orientation: Orientation
}>

export type Robot = Readonly<{
  robotId: RobotId
  playerId: PlayerId
  robotDesignId: RobotDesignId
  colour: string
  position: Position
}>

export const GEAR_ROTATIONS = ['CLOCKWISE', 'COUNTERCLOCKWISE'] as const

export type GearRotation = typeof GEAR_ROTATIONS[number]

// The number of beams a board laser fires.
export type LaserStrength = 1 | 2 | 3

export type Tile = Readonly<{
  position: Coordinate
  walls?: readonly Orientation[]
  checkpointNumber?: number
}> & (
  | Readonly<{
      type: 'EMPTY' | 'PIT' | 'START'
    }>
  | Readonly<{ type: 'REBOOT'; clearanceDirection?: Orientation }>
  | Readonly<{ type: 'GEAR'; rotation: GearRotation }>
  | Readonly<{ type: 'PUSH_PANEL'; direction: Orientation; activeRegisters: readonly number[] }>
  | Readonly<{ type: 'LASER'; laserOrientation: Orientation; laserStrength: LaserStrength }>
  // energyCube is false once a robot has taken the tile's cube.
  | Readonly<{ type: 'ENERGY'; energyCube: boolean }>
  | Readonly<{
    type: 'CONVEYOR'
    sprite: string
    direction: Orientation
  }>
)

export type Board = Readonly<{
  width: number
  height: number
  tiles: readonly Tile[]
}>

export type GamePhase = 'PROGRAMMING' | 'EXECUTING' | 'UPGRADE'

export type Antenna = Readonly<Coordinate & { angle: number }>

export const PROGRAMMING_DURATION_MS = 30_000

export type ProgrammingTimer =
  | Readonly<{ status: 'IDLE' | 'CLOSED' }>
  | Readonly<{ status: 'RUNNING'; deadline: number }>

export type ProgramTimerChanged = Readonly<{
  gameId: GameId
  serverTime: number
  timer: ProgrammingTimer
}>

// What a laser beam reaches when it fires. A beam leaves its laser's
// cell and stops at the first robot or the priority antenna in its path, at the
// first wall, or at the edge of the board.
export type LaserBeam = Readonly<{
  origin: Coordinate
  orientation: Orientation
  strength: LaserStrength
  // Cells the beam crosses beyond the laser's own cell
  cells: number
  end: 'WALL' | 'EDGE' | 'ROBOT' | 'ANTENNA'
  // The robot the beam hits; present only when end is ROBOT
  robotId?: RobotId
}>

// One robot taking an energy cube at the end of a register. A TILE cube leaves
// the energy tile empty for the rest of the game; a BANK cube is the bonus for
// ending the fifth register on an empty energy tile.
export type EnergyCollected = Readonly<{
  playerId: PlayerId
  position: Coordinate
  source: 'TILE' | 'BANK'
  // The player's energy after taking the cube.
  energy: number
}>

export type EnvironmentStepResolved = Readonly<{
  gameId: GameId
}> & (
  | Readonly<{
      kind: 'GEARS'
      robots: readonly Pick<Robot, 'robotId' | 'position'>[]
      checkpointProgress?: never
      energyCollected?: never
    }>
  | Readonly<{ kind: 'LASERS' | 'ROBOT_LASERS'; beams: readonly LaserBeam[]; robots?: never; checkpointProgress?: never; energyCollected?: never }>
  | Readonly<({ kind: 'CONVEYORS' } | { kind: 'PUSH_PANELS'; registerIndex: number; panels: readonly Coordinate[] }) & {
      robots: readonly Pick<Robot, 'robotId' | 'position'>[]
      reboots: readonly RebootEffect[]
      rebootsStaged?: true
      checkpointProgress?: never
      energyCollected?: never
    }>
  | Readonly<{
      kind: 'ENERGY'
      energyCollected: readonly EnergyCollected[]
      robots?: never
      checkpointProgress?: never
    }>
  | Readonly<{
      kind: 'CHECKPOINTS'
      checkpointProgress: readonly Pick<PlayerState, 'playerId' | 'lastCheckpoint'>[]
      robots?: never
      energyCollected?: never
    }>
)

export type EnvironmentStepKind = EnvironmentStepResolved['kind']

export type PublicGameState = Readonly<{
  gameId: GameId
  serverTime: number
  programmingTimer: ProgrammingTimer
  decisionPlayerId?: PlayerId | null
  rebootDecision?: RebootDecision
  checkpointCount: number
  currentRound: number
  antenna: Antenna
  board: Board
  robots: readonly Robot[]
  phase: GamePhase
  players: readonly PlayerState[]
  proposals?: readonly VoteProposal[]
  paused: boolean
  aborted: boolean
  winner : Winner | null
  // The upgrade shop while it is open, otherwise null.
  upgradeShop: UpgradeShop | null
}>

export type PlayerState = Readonly<{
  playerId: PlayerId
  lastCheckpoint: number
  // Energy cubes in the player's reserve.
  energy: number
  // Installed permanent and held temporary upgrades, at most three of each kind.
  upgrades: readonly UpgradeCard[]
  username: string
  programSubmitted: boolean
  upgradeDone: boolean
  connected: boolean
  registers: PublicRegisters
}>

export type PlayerLeft = Readonly<{ gameId: GameId; playerId: PlayerId; robotId: RobotId; paused?: boolean }>

export type GameAborted = Readonly<{ gameId: GameId }>
export type GameAdjourned = Readonly<{ gameId: GameId }>
export type Winner = Readonly<{ playerId: PlayerId; username: string }>
export type GameWon = Readonly<{ gameId: GameId; playerId: PlayerId; username: string }>


export type PlayerConnectionChanged = Readonly<{
  gameId: GameId
  playerId: PlayerId
  connected: boolean
  paused: boolean
}>

export type LeaveResult = Readonly<{
  outcome: 'LEFT' | 'INVALID_REQUEST' | 'GAME_NOT_FOUND' | 'INTERNAL_ERROR'
}>

export type DamageCounts = Readonly<{ drawPile: number; discardPile: number }>
export type DamageCountsChanged = DamageCounts & Readonly<{ gameId: GameId }>

export type CardsDealt = Readonly<{
  gameId: GameId
  playerId: PlayerId
  cards: readonly Card[]
}>

export type ProgramResultOutcome =
  | 'ACCEPTED'
  | 'INVALID_PROGRAM'
  | 'GAME_PAUSED'
  | 'GAME_ABORTED'
  | 'GAME_FINISHED'
  | 'ALREADY_SUBMITTED'
  | 'WRONG_PHASE'
  | 'NOT_A_MEMBER'
  | 'INVALID_REQUEST'
  | 'PLAYER_NOT_IN_GAME'
  | 'INTERNAL_ERROR'

export type ProgramResult = Readonly<{
  outcome: ProgramResultOutcome
}>

export type ProgramSubmitted = Readonly<{
  gameId: GameId
  playerId: PlayerId
}>

export type UpgradeStarted = Readonly<{
  gameId: GameId
}>

export type UpgradePlayerDone = Readonly<{
  gameId: GameId
  playerId: PlayerId
}>

export type UpgradeDoneResult = Readonly<{
  outcome:
    | 'ACCEPTED'
    | 'INVALID_REQUEST'
    | 'NOT_A_MEMBER'
    | 'GAME_PAUSED'
    | 'GAME_ABORTED'
    | 'GAME_FINISHED'
    | 'PLAYER_NOT_IN_GAME'
    | 'WRONG_PHASE'
    | 'ALREADY_DONE'
    | 'INTERNAL_ERROR'
}>

export type ProgramFinalized = Readonly<{
  gameId: GameId
  playerId: PlayerId
  reason: 'SUBMITTED' | 'TIMEOUT'
  cards: readonly [Card, Card, Card, Card, Card]
}>

// One robot rebooting during an action; fellAt can be just outside the board.
export type RebootEffect = Readonly<{
  robotId: RobotId
  fellAt: Coordinate
  landedAt: Coordinate
  cause?: 'WORM'
  orientation?: Orientation
  clearance?: Readonly<{ robotId: RobotId; from: Position; to: Position }>
}>

export type RebootDecision = Readonly<{
  id: string
  kind: 'reboot'
  robotId: RobotId
  registerIndex: number
  orientation: Orientation
  options: readonly Orientation[]
  fellAt: Coordinate
}>

export type RobotActionResolved = Readonly<{
  gameId: GameId
  registerIndex: number
  robotId: RobotId
  playerId: PlayerId
  instruction: Instruction
  // Movement or turn that occurred, including a command drawn by a damage card.
  resolvedInstruction: ResolvedInstruction | null
  position: Position
  pushedRobots: readonly Pick<Robot, 'robotId' | 'position'>[]
  // Every reboot the action caused, in order.
  reboots: readonly RebootEffect[]
  // The fall and landing arrived through game.decisionsChanged.
  rebootsStaged?: true
  // The acting player's energy after a Power Up; absent when energy did not change.
  energy?: number
}>

export type PublicRegisterStatus = 'EMPTY' | 'HIDDEN' | 'REVEALED'

export type PublicRegisterSlot =
  | Readonly<{ status: 'EMPTY' }>
  | Readonly<{ status: 'HIDDEN' }>
  | Readonly<{ status: 'REVEALED'; instruction: Instruction }>

export type PublicRegisters = readonly [
  PublicRegisterSlot,
  PublicRegisterSlot,
  PublicRegisterSlot,
  PublicRegisterSlot,
  PublicRegisterSlot,
]

export type UpdateRegistersResult = Readonly<{
  outcome:
    | 'ACCEPTED'
    | 'INVALID_REQUEST'
    | 'INVALID_PROGRAM'
    | 'NOT_A_MEMBER'
    | 'GAME_PAUSED'
    | 'GAME_ABORTED'
    | 'PLAYER_NOT_IN_GAME'
    | 'GAME_FINISHED'
    | 'WRONG_PHASE'
    | 'ALREADY_SUBMITTED'
    | 'INTERNAL_ERROR'
}>

type ProgrammingRegisterSlot = Readonly<{ status: 'EMPTY' | 'HIDDEN' }>

export type RegistersChanged = Readonly<{
  gameId: GameId
  playerId: PlayerId
  registers: readonly [
    ProgrammingRegisterSlot,
    ProgrammingRegisterSlot,
    ProgrammingRegisterSlot,
    ProgrammingRegisterSlot,
    ProgrammingRegisterSlot,
  ]
}>

export type CardDecision = Readonly<{
  id: string
  kind: 'card'
  registerIndex: number
  instruction: Extract<Instruction, 'SANDBOX_ROUTINE' | 'WEASEL_ROUTINE'>
  options: readonly Exclude<ResolvedInstruction, 'POWER_UP'>[]
}>

export type DamageDecision = Readonly<{
  id: string
  kind: 'damage'
  registerIndex: number
  instruction: DamageInstruction
  options: readonly DamageInstruction[]
}>

type Decision = CardDecision | DamageDecision | RebootDecision

export type DecisionGroup = Readonly<{
  id: string
  playerId: PlayerId
  decisions: readonly [Decision, ...Decision[]]
}>

export type DecisionsChanged = Readonly<{
  gameId: GameId
  decisionPlayerId: PlayerId | null
  decisionGroup?: DecisionGroup
  rebootDecision?: RebootDecision
  completedReboot?: RebootEffect
  startedAction?: RobotActionResolved | Extract<EnvironmentStepResolved, { reboots: unknown }>
}>

export type SubmitDecisions = Readonly<{
  groupId: string
  answers: readonly Readonly<{ decisionId: string; option: string }>[]
}>

export type DecisionResult = Readonly<{
  outcome: 'ACCEPTED' | 'INVALID_REQUEST' | 'NOT_A_MEMBER' | 'INVALID_DECISIONS' | 'GAME_PAUSED' | 'GAME_ABORTED' | 'GAME_FINISHED' | 'WRONG_PHASE' | 'INTERNAL_ERROR'
}>
export type GameInitialization = Readonly<{
  outcome: 'JOINED'
  assignment: PlayerAssignment
  decisionGroup?: DecisionGroup
  state: PublicGameState
  hand: readonly Card[]
  damageCounts?: DamageCounts
  program: PrivateProgram
  programSubmitted: boolean
}>
