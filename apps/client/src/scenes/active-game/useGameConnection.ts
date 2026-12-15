import type {
  CardsDealt,
  GameAborted,
  GameInitialization,
  GameWon,
  PlayerConnectionChanged,
  EnvironmentStepResolved,
  RegistersChanged,
  RobotActionResolved,
  PlayerLeft,
  RegisterCardIds,
  ProgramFinalized,
  ProgramTimerChanged,
  ProgramSubmitted,
  DecisionsChanged,
  SubmitDecisions,
  UpgradeBought,
  UpgradeShopChanged,
  UpgradeUsed,
  VotesChanged,
  UpgradePlayerDone,
  UpgradeStarted,
} from '@robo-rally/game-events'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ACKNOWLEDGEMENT_TIMEOUT_MS,
  type GameSocket,
} from '../../useGameSocket.ts'
import { useRobotPlaybackTimer } from './board/robotPlayback.ts'
import {
  createClientGameState,
  createSubmission,
  canProgram,
  canFinishUpgrade,
  gameStateReducer,
  type GameStateEvent,
} from './gameState.ts'

const upgradeRejections: Partial<Record<string, string>> = {
  ROBOT_REBOOTED: 'A rebooting robot cannot use upgrades this round.',
  WRONG_PHASE: 'Upgrades can only be used while programming or executing.',
  UPGRADE_NOT_OWNED: 'That upgrade is no longer yours to use.',
  GAME_PAUSED: 'The game is paused.',
}

const buyRejections: Partial<Record<string, string>> = {
  NOT_YOUR_TURN: 'It is not your turn to buy.',
  NOT_ENOUGH_ENERGY: 'You do not have enough energy for that upgrade.',
  UPGRADE_SLOTS_FULL: 'You already hold three upgrades of that kind.',
  ALREADY_OWNED: 'You already have that upgrade.',
  CARD_NOT_IN_SHOP: 'That upgrade is no longer for sale.',
  WRONG_PHASE: 'The upgrade shop is closed.',
  GAME_PAUSED: 'The game is paused.',
}

const registerEditEvents = new Set<GameStateEvent['type']>([
  'place', 'remove', 'move', 'clear', 'undo', 'redo',
])

export default function useGameConnection(socket: GameSocket) {
  const [state, setState] = useState(createClientGameState)
  const [localDeadline, setLocalDeadline] = useState<number | null>(null)
  const current = useRef(state)
  const generation = useRef(0)
  const clockRequest = useRef(0)
  const uncertainRegisters = useRef(false)
  const registerRequest = useRef(0)
  const needsReconciliation = useCallback(() => uncertainRegisters.current, [])

  const sampleClock = useCallback(function sampleClock(deadline: number, attempt = 0) {
    const request = ++clockRequest.current
    const requestGeneration = generation.current
    const sentAt = performance.now()
    socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emit('clock.get', {}, (error, result) => {
      const receivedAt = performance.now()
      const timer = current.current.programmingTimer
      if (!socket.connected ||
          generation.current !== requestGeneration || clockRequest.current !== request ||
          timer.status !== 'RUNNING' || timer.deadline !== deadline) return

      if (error || result.outcome !== 'CLOCK') {
        if (attempt < 2) sampleClock(deadline, attempt + 1)
        return
      }

      // Estimate the server timestamp at the midpoint of the round trip.
      const midpoint = sentAt + (receivedAt - sentAt) / 2
      setLocalDeadline(midpoint + (deadline - result.serverTime))
    })
  }, [socket])

  // Keep event-time state current so submission checks see updates before React renders.
  const dispatch = useCallback(function dispatch(event: GameStateEvent): void {
    const previous = current.current
    const next = gameStateReducer(previous, event)
    current.current = next
    setState(next)

    const timer = next.programmingTimer
    if (timer.status !== 'RUNNING' || previous.programmingTimer.status !== 'RUNNING' ||
        timer.deadline !== previous.programmingTimer.deadline ||
        next.assignment?.gameId !== previous.assignment?.gameId) {
      const serverTime = event.type === 'timer-changed' ? event.payload.serverTime
        : event.type === 'joined' ? event.result.state.serverTime : null
      setLocalDeadline(timer.status === 'RUNNING' && serverTime !== null
        ? performance.now() + (timer.deadline - serverTime) : null)
    }
    if (socket.connected && timer.status === 'RUNNING' && next !== previous &&
        (event.type === 'joined' || event.type === 'reconnected' || event.type === 'timer-changed')) {
      sampleClock(timer.deadline)
    }

    if (!socket.connected || !registerEditEvents.has(event.type) ||
        next.registers === previous.registers) return
    const requestGeneration = generation.current
    const handVersion = next.handVersion
    const request = ++registerRequest.current
    uncertainRegisters.current = true
    const [first, second, third, fourth, fifth] = next.registers
    const cardIds: RegisterCardIds = [
      first?.id ?? null, second?.id ?? null, third?.id ?? null, fourth?.id ?? null, fifth?.id ?? null,
    ]
    socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emit('game.updateRegisters', { cardIds }, (error, result) => {
      if (generation.current === requestGeneration && registerRequest.current === request &&
          !error && result.outcome === 'ACCEPTED') uncertainRegisters.current = false
      if (!socket.connected || generation.current !== requestGeneration ||
          current.current.handVersion !== handVersion || current.current.registers !== next.registers ||
          !canProgram(current.current)) return
      if (error || result.outcome !== 'ACCEPTED') {
        dispatch({ type: 'error', message: 'Could not save your register selection. Change it again or reconnect to restore the saved selection.' })
      }
    })
  }, [socket, sampleClock])

  const initialize = useCallback((result: GameInitialization) => {
    generation.current += 1
    uncertainRegisters.current = false
    dispatch({ type: 'joined', result, reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches })
  }, [dispatch])

  useEffect(() => {
    // Installed before joining. The acknowledgement initializes state synchronously
    // before Socket.IO delivers the subsequent gameplay events.
    const receive = (event: GameStateEvent) => {
      if (socket.connected && current.current.assignment !== null) dispatch(event)
    }
    const handleDisconnect = () => {
      generation.current += 1
      dispatch({ type: 'disconnected' })
    }
    const handleConnect = () => {
      if (socket.recovered && !needsReconciliation()) dispatch({ type: 'reconnected' })
    }
    const handleConnectError = (error: Error) => {
      if (current.current.assignment === null) return
      dispatch({ type: 'connect-error', message: error.message })
      if (error.message === 'USER_ALREADY_IN_GAME') socket.disconnect()
    }
    const handleCardsDealt = (hand: CardsDealt) => receive({ type: 'dealt', hand })
    const handleProgramFinalized = (payload: ProgramFinalized) => receive({ type: 'program-finalized', payload })
    const handleTimerChanged = (payload: ProgramTimerChanged) => receive({ type: 'timer-changed', payload })
    const handleActionResolved = (action: RobotActionResolved) => receive({
      type: 'action',
      action,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    })
    const handleVotesChanged = (payload: VotesChanged) => receive({ type: 'votes-changed', payload })
    const handlePlayerLeft = (payload: PlayerLeft) => receive({ type: 'player-left', payload })
    const handlePlayerConnectionChanged = (payload: PlayerConnectionChanged) =>
      receive({ type: 'player-connection-changed', payload })
    const handleAborted = (_payload: GameAborted) => receive({ type: 'aborted' })
    const handleWon = (payload: GameWon) => receive({ type: 'won', payload })
    const handleEnvironmentStep = (result: EnvironmentStepResolved) => receive({
      type: 'environment',
      result,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    })
    const handleRegistersChanged = (payload: RegistersChanged) => receive({ type: 'registers-changed', payload })
    const handleProgramSubmitted = (payload: ProgramSubmitted) => receive({ type: 'program-submitted', payload })
    const handleUpgradeStarted = (payload: UpgradeStarted) => receive({ type: 'upgrade-started', payload })
    const handleUpgradePlayerDone = (payload: UpgradePlayerDone) => receive({ type: 'upgrade-player-done', payload })
    const handleUpgradeUsed = (payload: UpgradeUsed) => receive({ type: 'upgrade-used', payload })
    const handleUpgradeShopChanged = (payload: UpgradeShopChanged) => receive({ type: 'upgrade-shop-changed', payload })
    const handleUpgradeBought = (payload: UpgradeBought) => receive({ type: 'upgrade-bought', payload })
    const handleDecisionsChanged = (payload: DecisionsChanged) => receive({
      type: 'decisions-changed', payload, reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    })

    socket.on('disconnect', handleDisconnect)
    socket.on('connect', handleConnect)
    socket.on('connect_error', handleConnectError)
    socket.on('cards.dealt', handleCardsDealt)
    socket.on('program.finalized', handleProgramFinalized)
    socket.on('program.timerChanged', handleTimerChanged)
    socket.on('robot.actionResolved', handleActionResolved)
    socket.on('game.votesChanged', handleVotesChanged)
    socket.on('game.playerLeft', handlePlayerLeft)
    socket.on('game.playerConnectionChanged', handlePlayerConnectionChanged)
    socket.on('game.aborted', handleAborted)
    socket.on('game.won', handleWon)
    socket.on('environment.stepResolved', handleEnvironmentStep)
    socket.on('game.registersChanged', handleRegistersChanged)
    socket.on('program.submitted', handleProgramSubmitted)
    socket.on('upgrade.started', handleUpgradeStarted)
    socket.on('upgrade.playerDone', handleUpgradePlayerDone)
    socket.on('game.decisionsChanged', handleDecisionsChanged)
    socket.on('upgrade.used', handleUpgradeUsed)
    socket.on('upgrade.shopChanged', handleUpgradeShopChanged)
    socket.on('upgrade.bought', handleUpgradeBought)
    return () => {
      generation.current += 1
      socket.off('disconnect', handleDisconnect)
      socket.off('connect', handleConnect)
      socket.off('connect_error', handleConnectError)
      socket.off('cards.dealt', handleCardsDealt)
      socket.off('program.finalized', handleProgramFinalized)
      socket.off('program.timerChanged', handleTimerChanged)
      socket.off('robot.actionResolved', handleActionResolved)
      socket.off('game.votesChanged', handleVotesChanged)
      socket.off('game.playerLeft', handlePlayerLeft)
      socket.off('game.playerConnectionChanged', handlePlayerConnectionChanged)
      socket.off('game.aborted', handleAborted)
      socket.off('game.won', handleWon)
      socket.off('environment.stepResolved', handleEnvironmentStep)
      socket.off('game.registersChanged', handleRegistersChanged)
      socket.off('program.submitted', handleProgramSubmitted)
      socket.off('upgrade.started', handleUpgradeStarted)
      socket.off('upgrade.playerDone', handleUpgradePlayerDone)
      socket.off('game.decisionsChanged', handleDecisionsChanged)
      socket.off('upgrade.used', handleUpgradeUsed)
      socket.off('upgrade.shopChanged', handleUpgradeShopChanged)
      socket.off('upgrade.bought', handleUpgradeBought)
    }
  }, [dispatch, socket, needsReconciliation])

  useRobotPlaybackTimer(state.playback, dispatch)

  const submit = useCallback(() => {
    const payload = createSubmission(current.current)
    if (!socket.connected || !payload) return
    const requestGeneration = generation.current
    const handVersion = current.current.handVersion
    dispatch({ type: 'submit' })
    socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emit('program.submit', payload, (error, result) => {
      // A failed acknowledgement from an old connection must not affect the new session.
      if (!socket.connected || generation.current !== requestGeneration) return
      dispatch(error
        ? { type: 'submission-unknown', handVersion }
        : { type: 'result', result, handVersion })
    })
  }, [dispatch, socket])

  const submitDecisions = useCallback((submission: SubmitDecisions) => {
    const currentState = current.current
    const group = currentState.decisionGroup
    if (!socket.connected || group?.id !== submission.groupId || currentState.submittingDecisions) return

    const requestGeneration = generation.current
    dispatch({ type: 'submitting-decisions' })
    socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emit(
      'game.submitDecisions',
      submission,
      (error, result) => {
        if (!socket.connected || generation.current !== requestGeneration || current.current.decisionGroup?.id !== group.id) return
        if (error || result.outcome !== 'ACCEPTED') {
          dispatch({
            type: 'error',
            message: error
              ? 'No acknowledgement. Retry Done or reconnect to restore the current decisions.'
              : 'Answers rejected. Check your selections and try again.',
          })
        }
      },
    )
  }, [dispatch, socket])

  const finishUpgrade = useCallback(() => {
    if (!socket.connected || !canFinishUpgrade(current.current)) return
    const requestGeneration = generation.current
    dispatch({ type: 'upgrade-submit' })
    socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emit('upgrade.done', {}, (error, result) => {
      if (!socket.connected || generation.current !== requestGeneration) return
      dispatch({ type: 'upgrade-result', result: error ? null : result })
    })
  }, [dispatch, socket])
  
   const vote = useCallback(async (proposalId: string, inFavour: boolean): Promise<boolean> => {
    if (!socket.connected) return false
    const requestGeneration = generation.current
    try {
      const result = await socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emitWithAck('game.vote', { proposalId, inFavour })
      return generation.current === requestGeneration && result.outcome === 'ACCEPTED'
    } catch {
      return false
    }
  }, [socket])

  const activateUpgrade = useCallback((cardId: string) => {
    if (!socket.connected) return
    const requestGeneration = generation.current
    socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emit('upgrade.use', { cardId }, (error, result) => {
      if (!socket.connected || generation.current !== requestGeneration) return
      if (error) {
        dispatch({ type: 'error', message: 'No acknowledgement. Check your energy, then try again.' })
      } else if (result.outcome !== 'ACCEPTED') {
        dispatch({ type: 'error', message: upgradeRejections[result.outcome] ?? 'Could not use the upgrade.' })
      }
    })
  }, [dispatch, socket])

  const buyUpgrade = useCallback((cardId: string) => {
    if (!socket.connected) return
    const requestGeneration = generation.current
    socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emit('upgrade.buy', { cardId }, (error, result) => {
      if (!socket.connected || generation.current !== requestGeneration) return
      if (error) {
        dispatch({ type: 'error', message: 'No acknowledgement. Check the shop, then try again.' })
      } else if (result.outcome !== 'ACCEPTED') {
        dispatch({ type: 'error', message: buyRejections[result.outcome] ?? 'Could not buy the upgrade.' })
      }
    })
  }, [dispatch, socket])

  return {
    state, localDeadline, dispatch, submit, vote, submitDecisions, finishUpgrade, activateUpgrade, buyUpgrade,
    initialize, needsReconciliation,
  }
}
