import type { Orientation } from '@robo-rally/game-events'
import type { ActivationProgress, Game, NextActionResult } from '@/domain/game/index'

export function playRobotAction(game: Game): NextActionResult {
  let step = game.executeNextStep()
  while (step.type === 'reboot') {
    submitRebootFacing(game)._unsafeUnwrap()
    step = game.executeNextStep()
  }
  if (step.type !== 'robot') throw new Error('Expected robot action')
  return step.result
}

// Resolve register-end steps after the last robot's card.
export function resolveRobotAction(game: Game): NextActionResult {
  const result = playRobotAction(game)
  const environment = resolveEnvironmentProgress(game)
  return {
    ...result,
    roundConcluded: environment.roundConcluded || result.roundConcluded,
    declaredWinner: environment.declaredWinner ?? result.declaredWinner,
  }
}

export function resolveEnvironment(game: Game): boolean {
  return resolveEnvironmentProgress(game).roundConcluded
}

function resolveEnvironmentProgress(game: Game): ActivationProgress {
  let progress: ActivationProgress = { roundConcluded: false, declaredWinner: null }
  while (game.hasPendingEnvironment) {
    if (game.pendingDecisions?.decisions[0].kind === 'reboot') submitRebootFacing(game)._unsafeUnwrap()
    const { roundConcluded, declaredWinner } = game.executeNextStep().result
    progress = {
      roundConcluded: roundConcluded || progress.roundConcluded,
      declaredWinner: declaredWinner ?? progress.declaredWinner,
    }
  }
  return progress
}

export function submitRebootFacing(game: Game, playerId?: string, option?: Orientation) {
  const group = game.pendingDecisions
  const decision = group?.decisions[0]
  if (!group || decision?.kind !== 'reboot') throw new Error('Expected reboot decision')
  return game.submitDecisions(playerId ?? group.playerId, {
    groupId: group.id, answers: [{ decisionId: decision.id, option: option ?? decision.orientation }],
  })
}

// Every player finishes the upgrade phase, which deals new hands and starts programming.
export function completeUpgrade(game: Game): void {
  for (const player of game.players) game.markUpgradeDone(player.id)._unsafeUnwrap()
}
