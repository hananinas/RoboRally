import type { VotesChanged } from '@robo-rally/game-events'
import type { GameId, PlayerId, RobotId } from '@/domain/game/index'
import type { AssemblySession } from '@/transport/socketio/AssemblySession'
import type { LobbySession } from '@/transport/socketio/LobbySession'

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

export type Publish = (event: SessionEvent) => void
