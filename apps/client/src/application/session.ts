import type { GameInitialization } from '@robo-rally/game-events'
import {
  createClientGameState, gameStateReducer, isLocalGameEvent,
  type ClientGameState, type GameStateEvent, type LocalGameEvent,
} from '../domain/game/gameState.ts'
import {
  createMembershipState, isLocalMembershipEvent, membershipReducer,
  type LocalMembershipEvent, type MembershipEvent, type MembershipState,
} from '../domain/membership/membershipState.ts'
import type { ServerEvent } from '../domain/serverEvent.ts'

/** What the client knows about the player's place in the service: where they are, and the game if they are in one. */
export type Session = Readonly<{
  membership: MembershipState
  game: ClientGameState
  /** How many seat-holders are connected to each assembly the client has heard about. None means it has closed. */
  connectedSeatsByGameId: ReadonlyMap<string, number>
  /** Increases every time the connection is lost. A reply that started in an earlier epoch is stale. */
  epoch: number
  /** The socket is connected. */
  connected: boolean
  /** A command is awaiting its acknowledgement, so no other may be sent. */
  busy: boolean
}>

export type SessionEvent =
  | ServerEvent
  | LocalMembershipEvent
  | LocalGameEvent
  | Readonly<{ type: 'connected'; recovered: boolean }>
  | Readonly<{ type: 'command-started' }>
  | Readonly<{ type: 'command-finished' }>

export function createSession(): Session {
  return {
    membership: createMembershipState(), game: createClientGameState(), connectedSeatsByGameId: new Map(),
    epoch: 0, connected: false, busy: false,
  }
}

type DomainEvent = Exclude<SessionEvent, Readonly<{ type: 'connected' | 'command-started' | 'command-finished' }>>

function membershipEventFor(event: DomainEvent): MembershipEvent | null {
  if (isLocalMembershipEvent(event)) return event
  return isLocalGameEvent(event) ? null : event
}

// Server events that arrive outside a game are not meant for the game.
function gameEventFor(event: DomainEvent, game: ClientGameState): GameStateEvent | null {
  if (isLocalGameEvent(event)) return event
  if (isLocalMembershipEvent(event)) return null
  return game.assignment !== null ? event : null
}

/** The game the player is being put into by this event, if it is one. */
export function initializationOf(
  event: SessionEvent,
): Readonly<{ initialization: GameInitialization; reducedMotion: boolean | undefined }> | null {
  if (event.type === 'game.started') {
    return { initialization: event.payload.initialization, reducedMotion: event.reducedMotion }
  }
  if (event.type === 'membership-result' && event.result.outcome === 'IN_GAME') {
    return { initialization: event.result.initialization, reducedMotion: event.reducedMotion }
  }
  return null
}

function endsGame(event: DomainEvent): boolean {
  return event.type === 'left' || event.type === 'game.adjourned' ||
    (event.type === 'membership-result' && event.result.outcome === 'NO_MEMBERSHIP')
}

function connectedSeatsAfter(known: ReadonlyMap<string, number>, event: DomainEvent): ReadonlyMap<string, number> {
  if (event.type === 'game.assemblyUpdated') {
    const { assembly } = event.payload
    const present = assembly.seats.filter((seat) => seat.presence === 'CONNECTED').length
    return new Map(known).set(assembly.gameId, present)
  }
  if (event.type === 'game.assemblyClosed') return new Map(known).set(event.payload.gameId, 0)
  return known
}

// A recovered connection keeps the game as it was, unless a register edit may have been lost on the way.
function reconnect(state: Session, recovered: boolean): Session {
  const trusted = recovered && !state.game.registersUnsaved
  return {
    ...state,
    connected: true,
    membership: trusted && state.membership.status === 'in-game'
      ? state.membership : membershipReducer(state.membership, { type: 'sync-requested' }),
    game: trusted ? gameStateReducer(state.game, { type: 'reconnected' }) : state.game,
  }
}

export function sessionReducer(state: Session, event: SessionEvent): Session {
  if (event.type === 'connected') return reconnect(state, event.recovered)
  if (event.type === 'command-started') return state.busy ? state : { ...state, busy: true }
  if (event.type === 'command-finished') return state.busy ? { ...state, busy: false } : state

  const membershipEvent = membershipEventFor(event)
  const membership = membershipEvent ? membershipReducer(state.membership, membershipEvent) : state.membership
  const entering = membership !== state.membership && membership.status === 'in-game' ? initializationOf(event) : null

  const gameEvent = gameEventFor(event, state.game)
  let game = gameEvent ? gameStateReducer(state.game, gameEvent) : state.game
  if (entering) {
    game = gameStateReducer(game, { type: 'joined', result: entering.initialization, reducedMotion: entering.reducedMotion })
  } else if (membership !== state.membership && endsGame(event)) {
    game = createClientGameState()
  }

  const connectedSeatsByGameId = connectedSeatsAfter(state.connectedSeatsByGameId, event)
  const lost = event.type === 'disconnected'
  const next: Session = {
    membership, game, connectedSeatsByGameId,
    epoch: lost ? state.epoch + 1 : state.epoch,
    connected: lost ? false : state.connected,
    busy: lost ? false : state.busy,
  }
  return (Object.keys(next) as (keyof Session)[]).every((key) => next[key] === state[key]) ? state : next
}

export type Change = Readonly<{ event: SessionEvent; previous: Session; next: Session }>

/** Holds the current `Session`. Sending an event replaces it with the reduced one, then tells the subscribers. */
export interface SessionStore {
  readonly state: Session
  readonly epoch: number
  /** Applies the event now. Listeners hear about it, in order, once the state has changed. */
  send: (event: SessionEvent) => void
  subscribe: (listener: (change: Change) => void) => () => void
}

export function createSessionStore(): SessionStore {
  let state = createSession()
  const listeners = new Set<(change: Change) => void>()
  const unheard: Change[] = []
  let announcing = false

  return {
    get state() { return state },
    get epoch() { return state.epoch },
    send(event) {
      const previous = state
      const next = sessionReducer(previous, event)
      if (next === previous) return
      state = next
      unheard.push({ event, previous, next })
      // A listener may send events of its own. They queue up so everyone hears the changes in order.
      if (announcing) return
      announcing = true
      try {
        for (let change = unheard.shift(); change; change = unheard.shift()) {
          for (const listener of Array.from(listeners)) listener(change)
        }
      } finally {
        announcing = false
        unheard.length = 0
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
