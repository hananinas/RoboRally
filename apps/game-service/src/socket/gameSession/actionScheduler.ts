import type { PendingCardChoice } from '@robo-rally/game-events'
import type { Game } from '@/domain/game/index'
import { presentCardsDealt, presentEnvironmentStepResolved, presentRobotActionResolved } from '@/socket/presenters/gamePresenter'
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
  let announcedChoiceId: string | null = null
  let scheduledAction: NodeJS.Immediate | undefined
  let announcedDecisionId: string | undefined
  let closed = false

  function publishDecision(): void {
    const pendingDecision = game.pendingDecision
    const decisionId = pendingDecision?.id
    if (decisionId === announcedDecisionId) return
    announcedDecisionId = decisionId

    const gameRoom = io.to(publicRoom)
    if (!pendingDecision) {
      gameRoom.emit('game.decisionChanged', { gameId: game.id, waitingForDecision: null })
      return
    }

    const chooserRoom = playerRoom(pendingDecision.playerId)
    const update = { gameId: game.id, waitingForDecision: pendingDecision.playerId }
    gameRoom.except(chooserRoom).emit('game.decisionChanged', update)
    io.to(chooserRoom).emit('game.decisionChanged', { ...update, pendingDecision })
  }

  function announceHands(): void {
    for (const player of game.players) {
      io.to(playerRoom(player.id)).emit('cards.dealt', presentCardsDealt(game.id, player))
    }
    onProgrammingStarted()
  }

  function announceChoice(choice: PendingCardChoice | null): void {
    const choiceId = choice?.choiceId ?? null
    if (choiceId === announcedChoiceId) return
    announcedChoiceId = choiceId
    io.to(publicRoom).emit('card.choiceChanged', { gameId: game.id, choice })
  }

  function announceProgress(result: { roundConcluded: boolean }): void {
    announceChoice(game.pendingChoice)
    announceWinnerIfConcluded()
    if (result.roundConcluded) announceHands()
  }

  function scheduleNextAction(): void {
    if (closed) return
    // A reply or departure can clear the prompt while activation is paused.
    publishDecision()
    if (scheduledAction || game.requirePhase('activation').isErr()) return
    scheduledAction = setImmediate(() => {
      scheduledAction = undefined
      if (closed || game.requirePhase('activation').isErr()) return
      try {
        const choice = game.prepareNextChoice()
        announceChoice(choice)
        if (choice) return

        const step = game.executeNextStep()
        if (step.type === 'decision') {
          publishDecision()
          return
        }
        if (step.type === 'robot') {
          io.to(publicRoom).emit('robot.actionResolved', presentRobotActionResolved(game, step.result))
        } else {
          const result = presentEnvironmentStepResolved(game.id, step.result)
          const changed = result.kind === 'GEARS' ? result.robots.length > 0 : result.checkpointProgress.length > 0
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
        game.abort()
        stop()
        io.to(publicRoom).emit('game.aborted', { gameId: game.id })
      }
    })
  }

  function stop(): void {
    closed = true
    clearImmediate(scheduledAction)
    publishDecision()
    onStop()
  }

  return { scheduleNextAction, announceProgress, stop }
}
