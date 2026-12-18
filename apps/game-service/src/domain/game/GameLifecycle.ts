/*
 * Author: Malte Janssen - s254294
 *
 * Other Contributors:
 * Upgrade: Hanan Choudhary Hadayat- s253866
 */

import { err, ok, type Result } from 'neverthrow'
import type { PlayerId } from '@/domain/game/ids'

export const GAME_PHASES = {
  PROGRAMMING: 'programming',
  ACTIVATION: 'activation',
  UPGRADE: 'upgrade',
} as const

export type GamePhase = typeof GAME_PHASES[keyof typeof GAME_PHASES]

export type LifecycleState =
  | { kind: 'active'; phase: GamePhase }
  | { kind: 'paused'; lastPhase: GamePhase }
  | { kind: 'abandoned'; lastPhase: GamePhase }
  | { kind: 'aborted'; lastPhase: GamePhase }
  | { kind: 'finished'; winnerId: PlayerId; lastPhase: GamePhase }

const NEXT_PHASES: Readonly<Record<GamePhase, readonly GamePhase[]>> = {
  [GAME_PHASES.PROGRAMMING]: [GAME_PHASES.ACTIVATION],
  [GAME_PHASES.ACTIVATION]: [GAME_PHASES.UPGRADE, GAME_PHASES.PROGRAMMING],
  [GAME_PHASES.UPGRADE]: [GAME_PHASES.PROGRAMMING],
}

const ENDED_ERRORS = {
  abandoned: 'GAME_ABANDONED',
  aborted: 'GAME_ABORTED',
  finished: 'GAME_FINISHED',
} as const

type EndedError = typeof ENDED_ERRORS[keyof typeof ENDED_ERRORS]

export type PauseError = 'ALREADY_PAUSED' | EndedError
export type ResumeError = 'NOT_PAUSED' | EndedError
export type AbortError = 'ALREADY_ABORTED' | Exclude<EndedError, 'GAME_ABORTED'>
export type AbandonError = 'ALREADY_ABANDONED' | Exclude<EndedError, 'GAME_ABANDONED'>
export type ActiveError = 'GAME_PAUSED' | EndedError
export type PhaseError = ActiveError | 'WRONG_PHASE'

export class GameLifecycle {
  #state: LifecycleState

  constructor(initialPhase: GamePhase) {
    this.#state = { kind: 'active', phase: initialPhase }
  }

  get isPaused(): boolean {
    return this.#state.kind === 'paused'
  }

  get isAborted(): boolean {
    return this.#state.kind === 'aborted'
  }

  get isAbandoned(): boolean {
    return this.#state.kind === 'abandoned'
  }

  get winnerId(): PlayerId | undefined {
    return this.#state.kind === 'finished' ? this.#state.winnerId : undefined
  }

  get lastPhase(): GamePhase {
    switch (this.#state.kind) {
      case 'active':
        return this.#state.phase
      case 'paused':
      case 'abandoned':
      case 'aborted':
      case 'finished':
        return this.#state.lastPhase
    }
  }

  requireActive(): Result<void, ActiveError> {
    if (this.#state.kind === 'paused') return err('GAME_PAUSED')
    if (this.#state.kind !== 'active') return err(ENDED_ERRORS[this.#state.kind])
    return ok(undefined)
  }

  requirePhase(phase: GamePhase): Result<void, 'WRONG_PHASE'> {
    return this.lastPhase === phase ? ok(undefined) : err('WRONG_PHASE')
  }

  pause(): Result<void, PauseError> {
    if (this.#state.kind === 'paused') return err('ALREADY_PAUSED')
    if (this.#state.kind !== 'active') return err(ENDED_ERRORS[this.#state.kind])
    this.#state = { kind: 'paused', lastPhase: this.#state.phase }
    return ok(undefined)
  }

  resume(): Result<void, ResumeError> {
    if (this.#state.kind === 'active') return err('NOT_PAUSED')
    if (this.#state.kind !== 'paused') return err(ENDED_ERRORS[this.#state.kind])
    this.#state = { kind: 'active', phase: this.#state.lastPhase }
    return ok(undefined)
  }

  abandon(): Result<void, AbandonError> {
    if (this.#state.kind === 'abandoned') return err('ALREADY_ABANDONED')
    if (this.#state.kind === 'aborted' || this.#state.kind === 'finished') {
      return err(ENDED_ERRORS[this.#state.kind])
    }
    this.#state = { kind: 'abandoned', lastPhase: this.lastPhase }
    return ok(undefined)
  }

  abort(): Result<void, AbortError> {
    if (this.#state.kind === 'aborted') return err('ALREADY_ABORTED')
    if (this.#state.kind === 'abandoned' || this.#state.kind === 'finished') {
      return err(ENDED_ERRORS[this.#state.kind])
    }
    this.#state = { kind: 'aborted', lastPhase: this.lastPhase }
    return ok(undefined)
  }

  enterPhase(next: GamePhase): void {
    if (this.#state.kind !== 'active' || !NEXT_PHASES[this.#state.phase].includes(next)) {
      throw new Error(`Cannot enter ${next} from ${JSON.stringify(this.#state)}`)
    }
    this.#state = { kind: 'active', phase: next }
  }

  finish(winnerId: PlayerId): void {
    if (this.#state.kind !== 'active' || this.#state.phase !== GAME_PHASES.ACTIVATION) {
      throw new Error(`Cannot finish from ${JSON.stringify(this.#state)}`)
    }
    this.#state = { kind: 'finished', winnerId, lastPhase: this.#state.phase }
  }
}
