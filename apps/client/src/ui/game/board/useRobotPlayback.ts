/*
 * Authors:
 * Nathan Dane - s244832
 * Hanan Choudhary Hadayat- s253866
 * Eirik Sigurstein - s242338
 * Bence Gattyan - s204773
 */

import { useCallback, useEffect, useReducer } from 'react'
import {
  createRobotPlaybackState,
  REDUCED_MOTION_DURATION_MS,
  REGISTER_REVEAL_DURATION_MS,
  robotPlaybackReducer,
  type ResolvedRobotAction,
  type Robot,
  type RobotPlaybackState,
} from '../../../domain/game/board/playback.ts'

export function useRobotPlaybackTimer(
  playback: Pick<RobotPlaybackState, 'active' | 'phases' | 'revealingRegister' | 'durationMs'>,
  dispatch: (event: { type: 'advance' }) => void,
) {
  const { active, phases: [phase], revealingRegister, durationMs } = playback
  useEffect(() => {
    if (!active) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const duration = revealingRegister
      ? reducedMotion ? 0 : REGISTER_REVEAL_DURATION_MS
      : reducedMotion ? REDUCED_MOTION_DURATION_MS : durationMs
    const timer = window.setTimeout(() => dispatch({ type: 'advance' }), duration)
    return () => window.clearTimeout(timer)
  }, [active, phase, revealingRegister, durationMs, dispatch])
}

export function useRobotPlayback(initialRobots: readonly Robot[]) {
  const [state, dispatch] = useReducer(
    robotPlaybackReducer,
    initialRobots,
    createRobotPlaybackState,
  )
  useRobotPlaybackTimer(state, dispatch)

  const enqueue = useCallback((action: ResolvedRobotAction) => {
    dispatch({ type: 'enqueue', action })
  }, [])

  return {
    robots: state.robots,
    enqueue,
  }
}
