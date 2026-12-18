/*
 * Main Authors:
 * Malte Janssen - s254294
 * Nathan Dane - s244832
 *
 * Additional Contributions:
 * Charlie Goddard - s245415
 * Eirik Sigurstein - s242338
 * Abid - s252729
 */


import type { DamageCounts, DecisionGroup } from '@robo-rally/game-events'
import {
  GAME_PHASES, isObservable,
  type Game, type GameProgress, type PlayerId, type RebootResult, type StartedAction,
} from '@/domain/game/index'
import type { Publish } from '@/application/events'
import { logError } from '@/logger'

export type ActionSchedulerDeps = {
  publish: Publish
  game: Game
  onWinnerDeclared: (playerId: PlayerId) => void
  onRoundConcluded: () => void
  onAborted: () => void
  resetPhaseTimer: () => void
  onStop: () => void
}

export type ActionScheduler = {
  scheduleNextAction: (completed?: RebootResult) => void
  announceDamage: () => void
  announceProgress: (progress: GameProgress) => void
  announceShop: () => void
  stop: () => void
}

export function createActionScheduler(
  {
    publish, game, onWinnerDeclared, onRoundConcluded, onAborted,
    resetPhaseTimer, onStop,
  }: ActionSchedulerDeps,
): ActionScheduler {
  let announcedGroupId: string | null = null
  // The shop only changes when a turn advances. Undefined means closed, null means all turns ended.
  let announcedBuyer: PlayerId | null | undefined
  let scheduledAction: NodeJS.Immediate | undefined
  let closed = false

  // The shop opens with the upgrade phase and changes as players buy, finish or leave.
  function announceShop(): void {
    const shop = game.upgradeShopState
    if (shop?.buyerId === announcedBuyer) return
    announcedBuyer = shop?.buyerId
    if (shop) publish({ kind: 'upgradeShopChanged', gameId: game.id, shop })
  }

  const damageCounts = new Map<PlayerId, DamageCounts>()

  function announceDamage(): void {
    for (const player of game.players) {
      const previous = damageCounts.get(player.id) ?? { drawPile: 0, discardPile: 0 }
      const counts = player.damageCounts
      if (previous.drawPile === counts.drawPile && previous.discardPile === counts.discardPile) continue
      damageCounts.set(player.id, counts)
      publish({ kind: 'damageChanged', gameId: game.id, playerId: player.id, counts })
    }
  }

  function announceHands(): void {
    publish({
      kind: 'handsDealt',
      gameId: game.id,
      hands: game.players.map((player) => ({ playerId: player.id, cards: player.hand })),
    })
    announceDamage()
    resetPhaseTimer()
  }

  function announceDecisions(
    decisionGroup: DecisionGroup | null, completed?: RebootResult, startedAction?: StartedAction,
  ): void {
    const groupId = decisionGroup?.id ?? null
    if (groupId === announcedGroupId) return
    announcedGroupId = groupId

    const chooser = decisionGroup && game.players.find(({ id }) => id === decisionGroup.playerId)!
    if (chooser && decisionGroup.decisions[0]?.kind !== 'reboot') {
      publish({
        kind: 'registersChanged',
        gameId: game.id, playerId: chooser.id, registers: game.registerViewsFor(chooser.id),
      })
    }
    publish({
      kind: 'decisionsChanged',
      gameId: game.id, group: decisionGroup, chooserId: chooser ? chooser.id : null,
      startedAction, completedReboot: completed,
    })
  }

  function announceProgress(progress: GameProgress, startedAction?: StartedAction): void {
    announceDecisions(game.pendingDecisions, undefined, startedAction)
    if (progress.declaredWinner !== null) onWinnerDeclared(progress.declaredWinner)
    if (progress.roundConcluded && game.lastActivePhase === GAME_PHASES.UPGRADE) {
      publish({ kind: 'upgradeStarted', gameId: game.id })
      resetPhaseTimer()
    }
    announceShop()
    // New hands are dealt once every player has finished the upgrade phase.
    if (progress.programmingStarted) {
      announceHands()
      // Record the round only now: a snapshot taken during the upgrade phase holds no hands.
      onRoundConcluded()
    }
  }

  function scheduleNextAction(completed?: RebootResult): void {
    if (closed) return
    if (completed) announceDecisions(game.pendingDecisions, completed)
    if (closed || game.requireActive().isErr()
      || game.requirePhase(GAME_PHASES.ACTIVATION).isErr() || scheduledAction) return
    scheduledAction = setImmediate(() => {
      scheduledAction = undefined
      if (closed || game.requireActive().isErr() || game.requirePhase(GAME_PHASES.ACTIVATION).isErr()) return
      try {
        const group = game.prepareNextDecisions()
        if (group) {
          announceDecisions(group)
          announceDamage()
          return
        }

        const step = game.executeNextStep()
        if (step.type === 'robot') {
          publish({ kind: 'robotActed', gameId: game.id, result: step.result })
        } else if (step.type === 'environment' && isObservable(step.result)) {
          publish({ kind: 'environmentResolved', gameId: game.id, changes: step.result })
        }
        announceDamage()
        announceProgress(step.result, step.type === 'reboot' ? step.startedAction : undefined)
        scheduleNextAction()
      } catch (error) {
        logError('Failed to execute next activation step', error, {
          source: 'actionScheduler',
          gameId: game.id,
          phase: game.lastActivePhase,
          registerIndex: game.currentRegister,
        })
        stop()
        onAborted()
      }
    })
  }

  function stop(): void {
    closed = true
    clearImmediate(scheduledAction)
    onStop()
  }

  return { scheduleNextAction, announceProgress, announceDamage, announceShop, stop }
}
