/*
 * Author: Malte Janssen - s254294
 */

import type { DamageCounts, DecisionGroup, ProgramFinalized, VotesChanged, Winner } from '@robo-rally/game-events'
import type { ProgrammingTimerState } from '@/application/game/programmingTimer'
import type {
  UpgradeChange, UpgradeShopState, Card, CompletedProgram, EnvironmentStepResult, GameId, NextActionResult, PlayerId,
  RebootResult, RegisterView, RobotId, StartedAction,
} from '@/domain/game/index'
import type { AssemblySession } from '@/application/assembly/AssemblySession'
import type { GameSession } from '@/application/game/GameSession'
import type { LobbySession } from '@/application/lobby/LobbySession'

/**
 * What a session reports when its state changes. A session never says how to word it or who
 * receives it; `sessionBridge` decides both.
 */
export type SessionEvent =
  | Readonly<{ kind: 'lobbyChanged'; session: LobbySession; exceptConnectionId?: string }>
  | Readonly<{ kind: 'assemblyChanged'; session: AssemblySession; absentUserIds: readonly string[] }>
  | Readonly<{ kind: 'assemblyClosed'; gameId: GameId; absentUserIds: readonly string[] }>
  | Readonly<{ kind: 'playerConnectionChanged'; gameId: GameId; playerId: PlayerId; connected: boolean; paused: boolean }>
  | Readonly<{ kind: 'playerLeft'; gameId: GameId; playerId: PlayerId; robotId: RobotId; paused?: boolean }>
  | Readonly<{ kind: 'votesChanged'; gameId: GameId; proposals: VotesChanged['proposals'] }>
  | Readonly<{ kind: 'handsDealt'; gameId: GameId; hands: readonly Readonly<{ playerId: PlayerId; cards: readonly Card[] }>[] }>
  | Readonly<{ kind: 'damageChanged'; gameId: GameId; playerId: PlayerId; counts: DamageCounts }>
  | Readonly<{ kind: 'registersChanged'; gameId: GameId; playerId: PlayerId; registers: readonly RegisterView[] }>
  | Readonly<{ kind: 'decisionsChanged'; gameId: GameId; group: DecisionGroup | null; chooserId: PlayerId | null; startedAction?: StartedAction; completedReboot?: RebootResult }>
  | Readonly<{ kind: 'upgradeBought'; gameId: GameId; bought: UpgradeChange }>
  | Readonly<{ kind: 'upgradeUsed'; gameId: GameId; used: UpgradeChange }>
  | Readonly<{ kind: 'upgradeShopChanged'; gameId: GameId; shop: UpgradeShopState }>
  | Readonly<{ kind: 'upgradeStarted'; gameId: GameId }>
  | Readonly<{ kind: 'robotActed'; gameId: GameId; result: NextActionResult }>
  | Readonly<{ kind: 'environmentResolved'; gameId: GameId; changes: EnvironmentStepResult }>
  | Readonly<{ kind: 'gameAborted'; gameId: GameId }>
  | Readonly<{ kind: 'programFinalized'; gameId: GameId; program: CompletedProgram; reason: ProgramFinalized['reason']; registers: readonly RegisterView[] }>
  | Readonly<{ kind: 'gameWon'; gameId: GameId; winner: Winner }>
  | Readonly<{ kind: 'gameAdjourned'; gameId: GameId; seats: readonly Readonly<{ connectionId: string; playerId: PlayerId }>[] }>
  | Readonly<{ kind: 'gameStarted'; session: GameSession }>
  | Readonly<{ kind: 'upgradeDone'; gameId: GameId; playerId: PlayerId }>
  | Readonly<{ kind: 'programmingTimerChanged'; gameId: GameId; timer: ProgrammingTimerState; playerId?: PlayerId }>

export type Publish = (event: SessionEvent) => void
