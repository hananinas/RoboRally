export type {
  ClientToServerEvents,
  ProgramResultAcknowledgement,
  ServerToClientEvents,
} from './events.js'
export type {
  Antenna,
  Board,
  Card,
  CardId,
  CardsDealt,
  ClockResult,
  Coordinate,
  EnvironmentStepKind,
  EnvironmentStepResolved,
  GearRotation,
  LaserStrength,
  LaserBeam,
  GameAborted,
  GameWon,
  Winner,
  GameId,
  GamePhase,
  GameInitialization,
  Orientation,
  PlayerAssignment,
  PlayerId,
  PlayerLeft,
  PlayerConnectionChanged,
  LeaveResult,
  PlayerState,
  Position,
  PrivateProgram,
  ProgramResult,
  ProgramResultOutcome,
  ProgramSubmitted,
  ProgramFinalized,
  ProgramTimerChanged,
  ProgrammingTimer,
  PublicGameState,
  PublicRegisterStatus,
  PublicRegisterSlot,
  PublicRegisters,
  RegistersChanged,
  Robot,
  RobotId,
  RobotActionResolved,
  RebootEffect,
  RebootDecision,
  Tile,
  UpdateRegisters,
  UpdateRegistersResult,
  User,
  UserId,
  DamageDecision,
  CardDecision,
  DamageCounts,
  DamageCountsChanged,
  DecisionGroup,
  DecisionsChanged,
  SubmitDecisions,
  DecisionResult,
} from './payloads.js'
export { PROGRAMMING_DURATION_MS } from './payloads.js'
export { submitProgramSchema } from './submitProgram.js'
export type { ProgramCardIds, SubmitProgram } from './submitProgram.js'
export { updateRegistersSchema } from './updateRegisters.js'
export type { RegisterCardIds } from './updateRegisters.js'

export { voteSchema } from './vote.js'
export type { Vote, VoteAction, VoteProposal, VoteResult, VotesChanged } from './vote.js'

export { damageInstructions, effects, isDamageInstruction } from './instructions.js'
export type { DamageInstruction, Instruction, ResolvedInstruction } from './instructions.js'

export * from './lobby.js'
