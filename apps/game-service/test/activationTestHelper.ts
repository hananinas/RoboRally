import type { ActivationProgress, Game, NextActionResult } from '@/domain/game/index'

// Resolve register-end steps after the last robot's card.
export function resolveRobotAction(game: Game): NextActionResult {
  const result = game.executeNextAction()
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
    const choice = game.rebootChoice
    if (choice) game.chooseRebootFacing(choice.playerId, choice.id, choice.direction)._unsafeUnwrap()
    const { roundConcluded, declaredWinner } = game.executeNextStep().result
    progress = {
      roundConcluded: roundConcluded || progress.roundConcluded,
      declaredWinner: declaredWinner ?? progress.declaredWinner,
    }
  }
  return progress
}
