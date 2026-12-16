import type { GameId } from '@/domain/game/index'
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

export type Publish = (event: SessionEvent) => void
