import type { DecisionGroup } from '@robo-rally/game-events'
import type { ActivationProgress, Game, PlayerId } from '@/domain/game/index'
import type { RebootResult } from '@/domain/game/Game'
import { presentCardsDealt, presentEnvironmentStepResolved, presentRegistersChanged, presentRebootChoice, presentRebootEffect, presentRobotActionResolved } from '@/socket/presenters/gamePresenter'
import type { GameSocketServer } from '@/socket/gameServer'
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
  announceProgress: (progress: ActivationProgress) => void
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
  let announcedRebootId: string | undefined
  let closed = false

  function announceHands(): void {
    for (const player of game.players) {
      io.to(playerRoom(player.id)).emit('cards.dealt', presentCardsDealt(game.id, player))
    }
    onProgrammingStarted()
  }

  function announceDecisions(decisionGroup: DecisionGroup | null): void {
    const groupId = decisionGroup?.id ?? null
    if (groupId === announcedGroupId) return
    announcedGroupId = groupId

    const update = { gameId: game.id, decisionPlayerId: decisionGroup?.playerId ?? null }
    if (!decisionGroup) {
      io.to(publicRoom).emit('game.decisionsChanged', update)
      return
    }
    const chooser = game.players.find(({ id }) => id === decisionGroup.playerId)!
    const room = playerRoom(chooser.id)
    io.to(publicRoom).emit('game.registersChanged', presentRegistersChanged(game, chooser))
    // A broadcast can disconnect an expired session and trigger a vote that removes the chooser.
    if (game.pendingDecisions !== decisionGroup) return
    io.to(publicRoom).except(room).emit('game.decisionsChanged', update)
    if (game.pendingDecisions === decisionGroup) {
      io.to(room).emit('game.decisionsChanged', { ...update, decisionGroup })
    }
  }

  function announceProgress(progress: ActivationProgress): void {
    announceDecisions(game.pendingDecisions)
    if (progress.declaredWinner !== null) onWinnerDeclared(progress.declaredWinner)
    if (progress.roundConcluded) {
      announceHands()
      onRoundConcluded()
    }
  }

  function scheduleNextAction(completed?: RebootResult): void {
    if (closed) return
    const choice = game.rebootChoice
    if (choice?.id !== announcedRebootId) {
      announcedRebootId = choice?.id
      io.to(publicRoom).emit('game.rebootChoiceChanged', {
        gameId: game.id,
        choice: choice && presentRebootChoice(choice),
        ...(completed ? { completed: presentRebootEffect(completed) } : {}),
      })
    }
    if (closed || game.rebootChoice || game.requirePhase('activation').isErr() || scheduledAction) return
    scheduledAction = setImmediate(() => {
      scheduledAction = undefined
      if (closed || game.requirePhase('activation').isErr()) return
      try {
        const group = game.prepareNextDecisions()
        announceDecisions(group)
        if (group || game.paused) return

        const step = game.executeNextStep()
        if (step.type === 'robot') {
          io.to(publicRoom).emit(
            'robot.actionResolved', presentRobotActionResolved(game.id, step.result, step.rebootChoicesResolved),
          )
        } else if (step.type === 'environment') {
          const result = presentEnvironmentStepResolved(game.id, step.result, step.rebootChoicesResolved)
          const changed = result.kind === 'CHECKPOINTS' ? result.checkpointProgress.length > 0 : result.robots.length > 0
          if (changed) io.to(publicRoom).emit('environment.stepResolved', result)
        }
        announceProgress(step.result)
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

  return { scheduleNextAction, announceProgress, stop }
}
