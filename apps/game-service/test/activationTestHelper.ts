import type { Orientation } from '@robo-rally/game-events'
import { mergeProgress, NO_PROGRESS, type Game, type GameProgress, type NextActionResult } from '@/domain/game/index'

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
  return { ...result, ...mergeProgress(environment, result) }
}

export function resolveEnvironment(game: Game): boolean {
  return resolveEnvironmentProgress(game).roundConcluded
}

function resolveEnvironmentProgress(game: Game): GameProgress {
  let progress: GameProgress = NO_PROGRESS
  while (game.hasPendingEnvironment) {
    if (game.pendingDecisions?.decisions[0].kind === 'reboot') submitRebootFacing(game)._unsafeUnwrap()
    progress = mergeProgress(progress, game.executeNextStep().result)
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
export function completeUpgrade(game: Game): GameProgress {
  return game.players.reduce(
    (progress, player) => mergeProgress(progress, game.markUpgradeDone(player.id)._unsafeUnwrap()),
    NO_PROGRESS,
  )
}
