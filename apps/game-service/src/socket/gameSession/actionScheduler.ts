import type { DecisionGroup } from '@robo-rally/game-events'
import type { Game } from '@/domain/game/index'
import { presentCardsDealt, presentEnvironmentStepResolved, presentRegistersChanged, presentRobotActionResolved } from '@/socket/presenters/gamePresenter'
import type { GameSocketServer } from '@/socket/gameServer'
import { logError } from '@/logger'

export type ActionSchedulerDeps = {
  io: GameSocketServer
  game: Game
  publicRoom: string
  playerRoom: (playerId: string) => string
  announceWinnerIfConcluded: () => void
  onProgrammingStarted: () => void
  onStop: () => void
}

export type ActionScheduler = {
  scheduleNextAction: () => void
  announceProgress: (result: { roundConcluded: boolean }) => void
  stop: () => void
}

export function createActionScheduler(
  { io, game, publicRoom, playerRoom, announceWinnerIfConcluded, onProgrammingStarted, onStop }: ActionSchedulerDeps,
): ActionScheduler {
  let announcedGroupId: string | null = null
  let scheduledAction: NodeJS.Immediate | undefined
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

  function announceProgress(result: { roundConcluded: boolean }): void {
    announceDecisions(game.pendingDecisions)
    announceWinnerIfConcluded()
    if (result.roundConcluded) announceHands()
  }

  function scheduleNextAction(): void {
    if (closed || scheduledAction || game.requirePhase('activation').isErr()) return
    scheduledAction = setImmediate(() => {
      scheduledAction = undefined
      if (closed || game.requirePhase('activation').isErr()) return
      try {
        const group = game.prepareNextDecisions()
        announceDecisions(group)
        if (group || game.paused) return

        const step = game.executeNextStep()
        if (step.type === 'robot') {
          io.to(publicRoom).emit('robot.actionResolved', presentRobotActionResolved(game, step.result))
        } else {
          const result = presentEnvironmentStepResolved(game.id, step.result)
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
