/*
 * Authors:
 * Bence Gattyan - s204773
 * Nathan Dane - s244832
 * Pratha - s261483
 * Hanan Choudhary Hadayat- s253866
 */

import type {
  AssemblyView, LobbyJoinResult, LobbyState, MembershipResult, ReopenResult, User,
} from '@robo-rally/game-events'
import type { ServerEvent } from '../serverEvent.ts'

/**
 * Where the player stands with the service. `in-lobby` is the waiting room of a new game. `in-assembly` is the waiting
 * room of a reopened saved game, where its seat-holders gather until the player who reopened it continues it.
 * `resyncing` means the client is asking the service which of these applies.
 */
export type MembershipState =
  | { status: 'resyncing'; user: User | null }
  | { status: 'browsing'; user: User; error: string | null }
  | { status: 'joining'; user: User; lobbyId: string | null }
  | { status: 'in-lobby'; user: User; lobby: LobbyState; error: string | null }
  | { status: 'in-assembly'; user: User; assembly: AssemblyView; error: string | null }
  | { status: 'in-game'; user: User; gameId: string }
  | { status: 'sync-failed'; user: User | null; error: string }

export type LocalMembershipEvent =
  | { type: 'lobby-requested'; lobbyId: string | null }
  | { type: 'lobby-result'; result: LobbyJoinResult }
  | { type: 'reopen-result'; result: ReopenResult }
  | { type: 'sync-requested' }
  | { type: 'membership-result'; result: MembershipResult; reducedMotion?: boolean }
  | { type: 'error'; error: string }
  | { type: 'left' }
  | { type: 'disconnected' }

export type MembershipEvent = ServerEvent | LocalMembershipEvent

// Listing every local event is checked by the compiler, so a new one cannot be forgotten.
const localMembershipEventTypes: Record<LocalMembershipEvent['type'], true> = {
  'lobby-requested': true, 'lobby-result': true, 'reopen-result': true, 'sync-requested': true,
  'membership-result': true, 'error': true, 'left': true, 'disconnected': true,
}

export function isLocalMembershipEvent(event: { readonly type: string }): event is LocalMembershipEvent {
  return Object.hasOwn(localMembershipEventTypes, event.type)
}

export function createMembershipState(): MembershipState {
  return { status: 'resyncing', user: null }
}

export function membershipReducer(state: MembershipState, event: MembershipEvent): MembershipState {
  switch (event.type) {
    case 'lobby-requested':
      return state.status === 'browsing' ? { status: 'joining', user: state.user, lobbyId: event.lobbyId } : state
    case 'lobby-result':
      if (state.status !== 'joining') return state
      return event.result.outcome === 'LOBBY_JOINED'
        ? { status: 'in-lobby', user: state.user, lobby: event.result.lobby, error: null }
        : { status: 'browsing', user: state.user, error: event.result.outcome }
    case 'lobby.updated':
      return state.status === 'in-lobby' && state.lobby.lobbyId === event.payload.lobby.lobbyId
        ? { ...state, lobby: event.payload.lobby } : state
    case 'reopen-result':
      if (state.status !== 'browsing' && state.status !== 'joining') return state
      return event.result.outcome === 'ASSEMBLING'
        ? { status: 'in-assembly', user: state.user, assembly: event.result.assembly, error: null }
        : { status: 'browsing', user: state.user, error: event.result.outcome }
    case 'game.assemblyUpdated':
      return state.status === 'in-assembly' && state.assembly.gameId === event.payload.assembly.gameId
        ? { ...state, assembly: event.payload.assembly, error: null } : state
    case 'game.started':
      return state.status === 'in-lobby' || state.status === 'joining' || state.status === 'in-assembly'
        ? { status: 'in-game', user: state.user, gameId: event.payload.initialization.assignment.gameId } : state
    case 'sync-requested':
      return { status: 'resyncing', user: state.user }
    case 'membership-result': {
      if (state.status !== 'resyncing') return state
      const result = event.result
      if (result.outcome === 'NO_MEMBERSHIP') return { status: 'browsing', user: result.user, error: null }
      if (result.outcome === 'IN_LOBBY') return { status: 'in-lobby', user: result.user, lobby: result.lobby, error: null }
      if (result.outcome === 'IN_GAME') return { status: 'in-game', user: result.user, gameId: result.initialization.assignment.gameId }
      if (result.outcome === 'IN_ASSEMBLY') return { status: 'in-assembly', user: result.user, assembly: result.assembly, error: null }
      return { status: 'sync-failed', user: state.user, error: result.outcome }
    }
    case 'error':
      if (state.status === 'resyncing') return { status: 'sync-failed', user: state.user, error: event.error }
      if (state.status === 'in-lobby' || state.status === 'browsing' || state.status === 'in-assembly') {
        return { ...state, error: event.error }
      }
      return state
    case 'left':
    case 'game.adjourned':
      return state.user ? { status: 'browsing', user: state.user, error: null } : state
    case 'disconnected':
      return state.status === 'in-game' ? state : { status: 'resyncing', user: state.user }
    default:
      return state
  }
}
