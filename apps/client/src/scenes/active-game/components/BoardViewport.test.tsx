import type { RobotDefinition } from '@robo-rally/game-events'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RobotSpriteProvider } from '../../../robotSprites.tsx'
import BoardViewport from './BoardViewport.tsx'
import { DEMO_BOARD, DEMO_ROBOTS } from '../board/demoBoard.ts'

const LAYERS = 8

const sheet = (shape: string) => `<svg xmlns="http://www.w3.org/2000/svg">${
  Array.from({ length: LAYERS }, (_, index) =>
    `<symbol id="demo${index}" viewBox="0 0 57 87">${shape}</symbol>`).join('')
}</svg>`

const designs: readonly RobotDefinition[] = [
  { id: 'tank', name: 'Tank', sprite: sheet('<rect x="11" y="22" width="33" height="44" />'), previewSize: 175, retired: false },
]

function render(robotIndex: number, robots: readonly RobotDefinition[]): string {
  return renderToStaticMarkup(
    <RobotSpriteProvider robots={robots}>
      <BoardViewport board={DEMO_BOARD} robots={[{ ...DEMO_ROBOTS[robotIndex]!, angle: 0 }]} />
    </RobotSpriteProvider>,
  )
}

describe('BoardViewport robot sprites', () => {
  it('draws one layer per sprite symbol, tagged with the design it came from', () => {
    const markup = render(0, designs)

    expect(markup.match(/data-robot-sprite-id="tank"/g)).toHaveLength(LAYERS)
    expect(markup).toMatch(/<svg[^>]*data-robot-sprite-id="tank"[^>]*>[\s\S]*?<rect x="11" y="22" width="33"/)
    expect(markup).toContain('viewBox="0 0 57 87"')
  })

  it('still draws a robot while the designs are being fetched', () => {
    const markup = render(0, [])

    expect(markup).toContain('data-robot-sprite-id="tank"')
    expect(markup).toContain('viewBox="0 0 100 100"')
  })
})
