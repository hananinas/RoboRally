import type { RobotDefinition } from '@robo-rally/game-events'

// Ids, not sprites: the client owns the .hbls assets, imports them with Vite's
// ?raw and guards the id-to-asset pairing in RobotPreview.test.tsx. The lobby
// only ever sends the id and name on, hence the empty icon.
export const robotCatalog = [
  { id: 'tank', name: 'Tank', icon: '' },
  { id: 'fork-clamp', name: 'Fork Clamp', icon: '' },
] satisfies readonly RobotDefinition[]

const robotsById = new Map<string, RobotDefinition>(
  robotCatalog.map((robot): [string, RobotDefinition] => [robot.id, robot]),
)

export const DEFAULT_ROBOT_ID = robotCatalog[0]!.id

export function findRobotDefinition(id: string): RobotDefinition | undefined {
  return robotsById.get(id)
}
