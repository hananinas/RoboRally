import type { RobotDefinition, RobotSpriteId } from '@robo-rally/game-events'
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { parseRobotSheet, placeholderPreview, type RobotPreviewDefinition } from './scenes/entry/robotPreviews.ts'

const RobotSprites = createContext<ReadonlyMap<RobotSpriteId, RobotPreviewDefinition>>(new Map())

export function RobotSpriteProvider({ robots, children }: { robots: readonly RobotDefinition[]; children: ReactNode }) {
  const sprites = useMemo(() => {
    const parsed = new Map<RobotSpriteId, RobotPreviewDefinition>()
    for (const robot of robots) {
      const sheet = parseRobotSheet(robot.sprite)
      if (sheet) parsed.set(robot.id, { ...sheet, previewSize: robot.previewSize })
    }
    return parsed
  }, [robots])

  return <RobotSprites.Provider value={sprites}>{children}</RobotSprites.Provider>
}

export function useRobotSprites(): ReadonlyMap<RobotSpriteId, RobotPreviewDefinition> {
  return useContext(RobotSprites)
}

export function useRobotSprite(robotSpriteId: RobotSpriteId): RobotPreviewDefinition {
  return useRobotSprites().get(robotSpriteId) ?? placeholderPreview
}
