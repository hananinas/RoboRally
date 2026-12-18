/*
 * Authors:
 * Bence Gattyan - s204773
 * Hanan Choudhary Hadayat- s253866
 * Nathan Dane - s244832
 * Eirik Sigurstein - s242338
 * Charlie Goddard - s245415
 * Abid - s252729
 */

import type { RegisterCardIds, SubmitDecisions } from '@robo-rally/game-events'
import { canFinishUpgrade, canProgram, createSubmission, type ClientGameState } from '../../domain/game/gameState.ts'
import { initializationOf } from '../session.ts'
import type { ActionDeps } from '../runCommand.ts'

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

const MAX_CLOCK_RETRIES = 2
const registerEdits = new Set<string>(['place', 'remove', 'move', 'clear', 'undo', 'redo'])

export function createGameActions({ store, commands }: ActionDeps) {
  let latestClockRequest = 0
  let latestRegisterSave = 0

  function submitProgram(): void {
    const { game, connected } = store.state
    const payload = createSubmission(game)
    if (!connected || !payload) return
    const epoch = store.epoch
    const { handVersion } = game
    store.send({ type: 'submit' })
    void commands.program.submit(payload).then(
      (result) => ({ type: 'result', result, handVersion }) as const,
      () => ({ type: 'submission-unknown', handVersion }) as const,
    ).then((event) => {
      // A reply from an old connection must not affect the new session.
      if (store.epoch === epoch) store.send(event)
    })
  }

  function submitDecisions(submission: SubmitDecisions): void {
    const { game, connected } = store.state
    const group = game.decisionGroup
    if (!connected || group?.id !== submission.groupId || game.submittingDecisions) return
    const epoch = store.epoch
    store.send({ type: 'submitting-decisions' })
    void commands.game.submitDecisions(submission).then(
      (result) => result.outcome === 'ACCEPTED' ? null : 'Answers rejected. Check your selections and try again.',
      () => 'No acknowledgement. Retry Done or reconnect to restore the current decisions.',
    ).then((message) => {
      if (store.epoch !== epoch || store.state.game.decisionGroup?.id !== group.id || message === null) return
      store.send({ type: 'game-error', message })
    })
  }

  function requestUpgrade(command: 'buy' | 'use', cardId: string): void {
    if (!store.state.connected) return
    const epoch = store.epoch
    void commands.upgrade[command](cardId).catch(() => null).then((result) => {
      if (store.epoch !== epoch || !store.state.connected || result?.outcome === 'ACCEPTED') return
      const messages = command === 'buy' ? buyRejections : upgradeRejections
      const message = result ? messages[result.outcome] ?? `Could not ${command} the upgrade.`
        : 'No acknowledgement. Check your energy, then try again.'
      store.send({ type: 'game-error', message })
    })
  }

  function finishUpgrade(): void {
    if (!store.state.connected || !canFinishUpgrade(store.state.game)) return
    const epoch = store.epoch
    store.send({ type: 'upgrade-submit' })
    void commands.upgrade.done().catch(() => null).then((result) => {
      if (store.epoch === epoch) store.send({ type: 'upgrade-result', result })
    })
  }

  /** Whether the vote was accepted. */
  async function vote(proposalId: string, inFavour: boolean): Promise<boolean> {
    if (!store.state.connected) return false
    const epoch = store.epoch
    try {
      const result = await commands.game.vote(proposalId, inFavour)
      return store.epoch === epoch && result.outcome === 'ACCEPTED'
    } catch {
      return false
    }
  }

  // The timer's deadline arrives on the server's clock. One round trip tells how far that is from this device's clock.
  function sampleClock(deadline: number, attempt = 0): void {
    const request = ++latestClockRequest
    const epoch = store.epoch
    const sentAt = performance.now()
    const retry = () => { if (attempt < MAX_CLOCK_RETRIES) sampleClock(deadline, attempt + 1) }
    const wanted = () => store.state.connected && store.epoch === epoch && latestClockRequest === request
    commands.game.getClock().then((result) => {
      const receivedAt = performance.now()
      const timer = store.state.game.programmingTimer
      if (!wanted() || timer.status !== 'RUNNING' || timer.deadline !== deadline) return
      if (result.outcome !== 'CLOCK') return retry()

      // Estimate the server timestamp at the midpoint of the round trip.
      const midpoint = sentAt + (receivedAt - sentAt) / 2
      store.send({ type: 'clock-sampled', localDeadline: midpoint + (deadline - result.serverTime) })
    }, () => {
      if (wanted()) retry()
    })
  }

  function saveRegisters(game: ClientGameState): void {
    const epoch = store.epoch
    const { handVersion, registers } = game
    const save = ++latestRegisterSave
    store.send({ type: 'registers-unsaved' })
    const [first, second, third, fourth, fifth] = registers
    const cardIds: RegisterCardIds = [
      first?.id ?? null, second?.id ?? null, third?.id ?? null, fourth?.id ?? null, fifth?.id ?? null,
    ]
    const failed = () => {
      const now = store.state.game
      if (!store.state.connected || store.epoch !== epoch ||
          now.handVersion !== handVersion || now.registers !== registers || !canProgram(now)) return
      store.send({
        type: 'game-error',
        message: 'Could not save your register selection. Change it again or reconnect to restore the saved selection.',
      })
    }
    void commands.game.updateRegisters(cardIds).then((result) => {
      if (result.outcome !== 'ACCEPTED') return failed()
      if (store.epoch === epoch && latestRegisterSave === save) store.send({ type: 'registers-saved' })
    }, failed)
  }

  /**
   * Does what the game needs after each change to the session: works out the timer's deadline on this
   * device's clock, and saves the registers after the player edits them.
   * Returns the function that stops.
   */
  function keepInStep(): () => void {
    return store.subscribe(({ event, previous, next }) => {
      const before = previous.game
      const game = next.game
      const timer = game.programmingTimer
      const entered = initializationOf(event)

      if (timer.status !== 'RUNNING' || before.programmingTimer.status !== 'RUNNING' ||
          timer.deadline !== before.programmingTimer.deadline ||
          game.assignment?.gameId !== before.assignment?.gameId) {
        const serverTime = event.type === 'program.timerChanged' ? event.payload.serverTime
          : entered?.initialization.state.serverTime ?? null
        store.send({
          type: 'clock-sampled',
          localDeadline: timer.status === 'RUNNING' && serverTime !== null
            ? performance.now() + (timer.deadline - serverTime) : null,
        })
      }
      if (timer.status === 'RUNNING' && game !== before && next.connected &&
          (entered || event.type === 'connected' || event.type === 'program.timerChanged')) {
        sampleClock(timer.deadline)
      }
      if (next.connected && registerEdits.has(event.type) && game.registers !== before.registers) {
        saveRegisters(game)
      }
    })
  }

  return {
    submitProgram, submitDecisions, finishUpgrade, vote, keepInStep,
    buyUpgrade: (cardId: string) => requestUpgrade('buy', cardId),
    activateUpgrade: (cardId: string) => requestUpgrade('use', cardId),
  }
}
