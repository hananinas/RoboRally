import type { RobotDesign, RobotDesignId } from '@robo-rally/game-events'
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { parseRobotSheet, placeholderPreview, type RobotPreviewDefinition } from './scenes/entry/robotPreviews.ts'

const RobotSprites = createContext<ReadonlyMap<RobotDesignId, RobotPreviewDefinition>>(new Map())

export function RobotSpriteProvider({ robots, children }: { robots: readonly RobotDesign[]; children: ReactNode }) {
  const sprites = useMemo(() => {
    const parsed = new Map<RobotDesignId, RobotPreviewDefinition>()
    for (const robot of robots) {
      const sheet = parseRobotSheet(robot.sprite)
      if (sheet) parsed.set(robot.id, { ...sheet, previewSize: robot.previewSize })
    }
    return parsed
  }, [robots])

  return <RobotSprites.Provider value={sprites}>{children}</RobotSprites.Provider>
}

export function useRobotSprites(): ReadonlyMap<RobotDesignId, RobotPreviewDefinition> {
  return useContext(RobotSprites)
}

export function useRobotSprite(robotDesignId: RobotDesignId): RobotPreviewDefinition {
  return useRobotSprites().get(robotDesignId) ?? placeholderPreview
}
