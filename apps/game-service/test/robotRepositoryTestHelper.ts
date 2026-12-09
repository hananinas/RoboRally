import type { RobotDefinition } from '@robo-rally/game-events'
import type { RobotRepository } from '@/infra/RobotRepository'

const SPRITE = '<svg xmlns="http://www.w3.org/2000/svg"><symbol id="a" viewBox="0 0 1 1"/></svg>'

export const FAKE_ROBOTS: readonly RobotDefinition[] = [
  { id: 'fork-clamp', name: 'Fork Clamp', sprite: SPRITE, previewSize: 150, retired: false },
  { id: 'tank', name: 'Tank', sprite: SPRITE, previewSize: 175, retired: false },
  { id: 'scrapped', name: 'Scrapped', sprite: SPRITE, previewSize: 120, retired: true },
]

export function fakeRobotRepository(all: readonly RobotDefinition[] = FAKE_ROBOTS): RobotRepository {
  return { loadAll: () => all }
}
