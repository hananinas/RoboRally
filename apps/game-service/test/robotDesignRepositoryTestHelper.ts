import type { RobotDesign } from '@robo-rally/game-events'
import type { RobotDesignRepository } from '@/infra/RobotDesignRepository'

const SPRITE = '<svg xmlns="http://www.w3.org/2000/svg"><symbol id="a" viewBox="0 0 1 1"/></svg>'

export const FAKE_ROBOT_DESIGNS: readonly RobotDesign[] = [
  { id: 'fork-clamp', name: 'Fork Clamp', sprite: SPRITE, previewSize: 150, retired: false },
  { id: 'tank', name: 'Tank', sprite: SPRITE, previewSize: 175, retired: false },
  { id: 'scrapped', name: 'Scrapped', sprite: SPRITE, previewSize: 120, retired: true },
]

export function fakeRobotDesignRepository(all: readonly RobotDesign[] = FAKE_ROBOT_DESIGNS): RobotDesignRepository {
  return { loadAll: () => all }
}
