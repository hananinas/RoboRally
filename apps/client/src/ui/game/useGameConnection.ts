/*
 * Authors:
 * Hanan Choudhary Hadayat- s253866
 * Pratha - s261483
 * Nathan Dane - s244832
 * Eirik Sigurstein - s242338
 * Bence Gattyan - s204773
 * Abid - s252729
 */

import { useCallback } from 'react'
import type { SessionStore } from '../../application/session.ts'
import type { Actions } from '../../application/actions.ts'
import useSession from '../shared/useSession.ts'
import type { GameStateEvent } from '../../domain/game/gameState.ts'
import { useRobotPlaybackTimer } from './board/useRobotPlayback.ts'

export default function useGameConnection(store: SessionStore, actions: Actions['game']) {
  const { game: state } = useSession(store)
  const dispatch = useCallback((event: GameStateEvent) => store.send(event), [store])

  useRobotPlaybackTimer(state.playback, dispatch)

  return {
    state, dispatch,
    submit: actions.submitProgram,
    vote: actions.vote,
    submitDecisions: actions.submitDecisions,
    buyUpgrade: actions.buyUpgrade,
    activateUpgrade: actions.activateUpgrade,
    finishUpgrade: actions.finishUpgrade,
  }
}
