import type { RobotDefinition } from '@robo-rally/game-events'
import type { RobotRepository } from '@/infra/RobotRepository'

export const FAKE_ROBOTS: readonly RobotDefinition[] = [
  { id: 'fork-clamp', name: 'Fork Clamp' },
  { id: 'tank', name: 'Tank' },
]

export function fakeRobotRepository(offered: readonly RobotDefinition[] = FAKE_ROBOTS): RobotRepository {
  return { loadOffered: () => offered }
}
