import type { AssemblyView } from './games.js'
import type { LobbyFailure, LobbyState } from './lobby.js'
import type { GameInitialization, User } from './payloads.js'

export type MembershipResult =
  | Readonly<{ outcome: 'NO_MEMBERSHIP'; user: User }>
  | Readonly<{ outcome: 'IN_LOBBY'; lobby: LobbyState; user: User }>
  | Readonly<{ outcome: 'IN_GAME'; initialization: GameInitialization; user: User }>
  | Readonly<{ outcome: 'IN_ASSEMBLY'; assembly: AssemblyView; user: User }>
  | LobbyFailure
