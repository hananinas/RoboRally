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

import type { AssemblyView } from './games.js'
import type { LobbyFailure, LobbyState } from './lobby.js'
import type { GameInitialization, User } from './payloads.js'

export type MembershipResult =
  | Readonly<{ outcome: 'NO_MEMBERSHIP'; user: User }>
  | Readonly<{ outcome: 'IN_LOBBY'; lobby: LobbyState; user: User }>
  | Readonly<{ outcome: 'IN_GAME'; initialization: GameInitialization; user: User }>
  | Readonly<{ outcome: 'IN_ASSEMBLY'; assembly: AssemblyView; user: User }>
  | LobbyFailure
