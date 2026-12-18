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

import type { CreateLobbyRequest, EmptyRequest, LobbyRequest, RobotSelectionRequest, LobbyState, LobbyListResult, LobbyJoinResult, LobbyLeaveResult, LobbyStartResult, RobotSelectionResult } from './lobby.js'
import type { MembershipResult } from './membership.js'
import type {
  AssemblyClosed, AssemblyUpdated, DetachResult, GameRequest, ReopenResult, StartRequest, StartResult,
} from './games.js'
import type {
  CardsDealt,
  DamageCountsChanged,
  DecisionResult,
  DecisionsChanged,
  SubmitDecisions,
  ClockResult,
  GameAborted,
  GameAdjourned,
  GameWon,
  GameInitialization,
  ProgramResult,
  ProgramSubmitted,
  ProgramFinalized,
  ProgramTimerChanged,
  RobotActionResolved,
  EnvironmentStepResolved,
  PlayerLeft,
  PlayerConnectionChanged,
  LeaveResult,
  RegistersChanged,
  UpdateRegisters,
  UpdateRegistersResult,
  UpgradePlayerDone,
  UpgradeDoneResult,
  UpgradeStarted,
} from './payloads.js'
import type { SubmitProgram } from './submitProgram.js'
import type { BuyUpgradeResult, UpgradeChange, UpgradeRequest, UpgradeShopChanged, UseUpgradeResult } from './upgrades.js'
import type { Vote, VoteResult, VotesChanged } from './vote.js'

export type ProgramResultAcknowledgement = (result: ProgramResult) => void

export interface ClientToServerEvents {
  'clock.get': (payload: EmptyRequest, acknowledge: (result: ClockResult) => void) => void
  'lobby.list': (payload: EmptyRequest, acknowledge: (result: LobbyListResult) => void) => void
  'lobby.create': (payload: CreateLobbyRequest, acknowledge: (result: LobbyJoinResult) => void) => void
  'lobby.join': (payload: LobbyRequest, acknowledge: (result: LobbyJoinResult) => void) => void
  'lobby.selectRobot': (payload: RobotSelectionRequest, acknowledge: (result: RobotSelectionResult) => void) => void
  'lobby.leave': (payload: EmptyRequest, acknowledge: (result: LobbyLeaveResult) => void) => void
  'lobby.start': (payload: EmptyRequest, acknowledge: (result: LobbyStartResult) => void) => void
  'membership.get': (payload: EmptyRequest, acknowledge: (result: MembershipResult) => void) => void
  'game.reopen': (payload: GameRequest, acknowledge: (result: ReopenResult) => void) => void
  'game.start': (payload: StartRequest, acknowledge: (result: StartResult) => void) => void
  'game.detach': (payload: EmptyRequest, acknowledge: (result: DetachResult) => void) => void
  'game.vote': (payload: Vote, acknowledge: (result: VoteResult) => void) => void
  'game.leave': (payload: EmptyRequest, acknowledge: (result: LeaveResult) => void) => void
  'game.updateRegisters': (payload: UpdateRegisters, acknowledge: (result: UpdateRegistersResult) => void) => void
  'program.submit': (
    payload: SubmitProgram,
    acknowledge: ProgramResultAcknowledgement,
  ) => void
  'upgrade.done': (payload: EmptyRequest, acknowledge: (result: UpgradeDoneResult) => void) => void
  'game.submitDecisions': (payload: SubmitDecisions, acknowledge: (result: DecisionResult) => void) => void
  'upgrade.use': (payload: UpgradeRequest, acknowledge: (result: UseUpgradeResult) => void) => void
  'upgrade.buy': (payload: UpgradeRequest, acknowledge: (result: BuyUpgradeResult) => void) => void
}

export interface ServerToClientEvents {
  'lobby.updated': (payload: { lobby: LobbyState }) => void
  'game.started': (payload: { initialization: GameInitialization }) => void
  'game.assemblyUpdated': (payload: AssemblyUpdated) => void
  'game.assemblyClosed': (payload: AssemblyClosed) => void
  'game.registersChanged': (payload: RegistersChanged) => void
  'game.votesChanged': (payload: VotesChanged) => void
  'game.playerLeft': (payload: PlayerLeft) => void
  'game.playerConnectionChanged': (payload: PlayerConnectionChanged) => void
  'cards.damageChanged': (payload: DamageCountsChanged) => void
  'cards.dealt': (payload: CardsDealt) => void
  'program.submitted': (payload: ProgramSubmitted) => void
  'program.finalized': (payload: ProgramFinalized) => void
  'upgrade.started': (payload: UpgradeStarted) => void
  'upgrade.playerDone': (payload: UpgradePlayerDone) => void
  'program.timerChanged': (payload: ProgramTimerChanged) => void
  'environment.stepResolved': (payload: EnvironmentStepResolved) => void
  'robot.actionResolved': (payload: RobotActionResolved) => void
  'game.aborted': (payload: GameAborted) => void
  'game.adjourned': (payload: GameAdjourned) => void
  'game.won': (payload: GameWon) => void
  'game.decisionsChanged': (payload: DecisionsChanged) => void
  'upgrade.used': (payload: UpgradeChange) => void
  'upgrade.shopChanged': (payload: UpgradeShopChanged) => void
  'upgrade.bought': (payload: UpgradeChange) => void
}
