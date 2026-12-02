import type { Game, NextActionResult } from '@/domain/game/index'

// Resolve register-end steps after the last robot's card.
export function resolveRobotAction(game: Game): NextActionResult {
  const result = game.executeNextAction()
  let roundConcluded = result.roundConcluded
  while (game.hasPendingEnvironment) roundConcluded = game.executeNextStep().result.roundConcluded
  return { ...result, roundConcluded }
}

// Every player finishes the upgrade phase, which deals new hands and starts programming.
export function completeUpgrade(game: Game): void {
  for (const player of game.players) game.markUpgradeDone(player.id)._unsafeUnwrap()
}
