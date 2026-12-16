import type { DamageCounts, DecisionGroup } from '@robo-rally/game-events'
import { GAME_PHASES, type Game, type GameProgress, type PlayerId } from '@/domain/game/index'
import type { RebootResult, StartedAction } from '@/domain/game/Game'
import { presentCardsDealt, presentConveyorStep, presentEnvironmentStepResolved, presentRegistersChanged, presentRebootEffect, presentRobotActionResolved } from '@/transport/socketio/presenters/gamePresenter'
import type { GameSocketServer } from '@/transport/socketio/gameServer'
import { logError } from '@/logger'

export type ActionSchedulerDeps = {
  io: GameSocketServer
  game: Game
  publicRoom: string
  playerRoom: (playerId: string) => string
  onWinnerDeclared: (playerId: PlayerId) => void
  onRoundConcluded: () => void
  onAborted: () => void
  onProgrammingStarted: () => void
  onStop: () => void
}

export type ActionScheduler = {
  scheduleNextAction: (completed?: RebootResult) => void
  announceDamage: () => void
  announceProgress: (progress: GameProgress) => void
  stop: () => void
}

export function createActionScheduler(
  {
    io, game, publicRoom, playerRoom, onWinnerDeclared, onRoundConcluded, onAborted,
    onProgrammingStarted, onStop,
  }: ActionSchedulerDeps,
): ActionScheduler {
  let announcedGroupId: string | null = null
  let scheduledAction: NodeJS.Immediate | undefined
  let closed = false

  const damageCounts = new Map<PlayerId, DamageCounts>()

  function announceDamage(): void {
    for (const player of game.players) {
      const previous = damageCounts.get(player.id) ?? { drawPile: 0, discardPile: 0 }
      const counts = player.damageCounts
      if (previous.drawPile === counts.drawPile && previous.discardPile === counts.discardPile) continue
      damageCounts.set(player.id, counts)
      io.to(playerRoom(player.id)).emit('cards.damageChanged', { gameId: game.id, ...counts })
    }
  }

  function announceHands(): void {
    for (const player of game.players) {
      io.to(playerRoom(player.id)).emit('cards.dealt', presentCardsDealt(game.id, player))
    }
    announceDamage()
    onProgrammingStarted()
  }

  function announceDecisions(
    decisionGroup: DecisionGroup | null, completed?: RebootResult, startedAction?: StartedAction,
  ): void {
    const groupId = decisionGroup?.id ?? null
    if (groupId === announcedGroupId) return
    announcedGroupId = groupId

    const decision = decisionGroup?.decisions[0]
    const rebootDecision = decision?.kind === 'reboot' ? decision : undefined
    const update = {
      gameId: game.id, decisionPlayerId: decisionGroup?.playerId ?? null, rebootDecision,
      ...(startedAction ? { startedAction: 'kind' in startedAction
        ? presentConveyorStep(game.id, startedAction)
        : presentRobotActionResolved(game.id, startedAction) } : {}),
      ...(completed ? { completedReboot: presentRebootEffect(completed) } : {}),
    }
    if (!decisionGroup) {
      io.to(publicRoom).emit('game.decisionsChanged', update)
      return
    }
    const chooser = game.players.find(({ id }) => id === decisionGroup.playerId)!
    const room = playerRoom(chooser.id)
    if (decision?.kind === 'card') io.to(publicRoom).emit('game.registersChanged', presentRegistersChanged(game, chooser))
    // A broadcast can disconnect an expired session and trigger a vote that removes the chooser.
    if (game.pendingDecisions !== decisionGroup) return
    io.to(publicRoom).except(room).emit('game.decisionsChanged', update)
    if (game.pendingDecisions === decisionGroup) {
      io.to(room).emit('game.decisionsChanged', { ...update, decisionGroup })
    }
  }

  function announceProgress(progress: GameProgress, startedAction?: StartedAction): void {
    announceDecisions(game.pendingDecisions, undefined, startedAction)
    if (progress.declaredWinner !== null) onWinnerDeclared(progress.declaredWinner)
    if (progress.roundConcluded && game.lastActivePhase === GAME_PHASES.UPGRADE) {
      io.to(publicRoom).emit('upgrade.started', { gameId: game.id })
    }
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
          io.to(publicRoom).emit('robot.actionResolved', presentRobotActionResolved(game.id, step.result))
        } else if (step.type === 'environment') {
          const result = presentEnvironmentStepResolved(game.id, step.result)
          const changed = result.kind === 'CHECKPOINTS' ? result.checkpointProgress.length > 0
            : 'beams' in result ? result.beams.length > 0
              : result.kind === 'ENERGY' ? result.energyCollected.length > 0
                : result.robots.length > 0
          if (changed) io.to(publicRoom).emit('environment.stepResolved', result)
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
        game.abort()
        io.to(publicRoom).emit('game.aborted', { gameId: game.id })
        onAborted()
      }
    })
  }

  function stop(): void {
    closed = true
    clearImmediate(scheduledAction)
    onStop()
  }

  return { scheduleNextAction, announceProgress, announceDamage, stop }
}
