import type { RobotDesign } from '@robo-rally/game-events'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RobotSpriteProvider } from '../../../../../src/ui/shared/robots/robotSprites.tsx'
import BoardViewport from '../../../../../src/ui/game/board/BoardViewport.tsx'
import { DEMO_BOARD, DEMO_ROBOTS } from '../../../../../src/domain/game/board/demoBoard.ts'
import { rectangularBoard } from '../../../../../src/domain/game/board/testBoards.ts'

const LAYERS = 8

const sheet = (shape: string) => `<svg xmlns="http://www.w3.org/2000/svg">${
  Array.from({ length: LAYERS }, (_, index) =>
    `<symbol id="demo${index}" viewBox="0 0 57 87">${shape}</symbol>`).join('')
}</svg>`

const designs: readonly RobotDesign[] = [
  { id: 'tank', name: 'Tank', sprite: sheet('<rect x="11" y="22" width="33" height="44" />'), previewSize: 175, retired: false },
]

function render(robotIndex: number, robots: readonly RobotDesign[]): string {
  return renderToStaticMarkup(
    <RobotSpriteProvider robots={robots}>
      <BoardViewport board={DEMO_BOARD} robots={[{ ...DEMO_ROBOTS[robotIndex]!, angle: 0 }]} />
    </RobotSpriteProvider>,
  )
}

describe('BoardViewport robot sprites', () => {
  it('draws one layer per sprite symbol, tagged with the design it came from', () => {
    const markup = render(0, designs)

    expect(markup.match(/data-robot-design-id="tank"/g)).toHaveLength(LAYERS)
    expect(markup).toMatch(/<svg[^>]*data-robot-design-id="tank"[^>]*>[\s\S]*?<rect x="11" y="22" width="33"/)
    expect(markup).toContain('viewBox="0 0 57 87"')
  })

  it('still draws a robot while the designs are being fetched', () => {
    const markup = render(0, [])

    expect(markup).toContain('data-robot-design-id="tank"')
    expect(markup).toContain('viewBox="0 0 100 100"')
  })
})

describe('BoardViewport energy tiles', () => {
  it('draws the energy sprites, with a cube only where one is left', () => {
    const board = rectangularBoard(2, 1, { energyTiles: [{ x: 0, y: 0, energyCube: true }, { x: 1, y: 0, energyCube: false }] })
    const markup = renderToStaticMarkup(<BoardViewport board={board} robots={[]} />)

    expect(markup).toContain('<symbol id="energyCube4"')
    expect(markup.match(/aria-label="Energy tile"/g)).toHaveLength(2)
    expect(markup.match(/aria-label="Energy cube"/g)).toHaveLength(1)
    expect(markup).toMatch(/data-board-component="energyCube4"[^>]*data-board-tile="0,0"/)
  })

  it('fades out a cube that a robot has taken and stops announcing it', () => {
    const board = rectangularBoard(1, 1, { energyTiles: [{ x: 0, y: 0, energyCube: true }] })
    const markup = renderToStaticMarkup(<BoardViewport board={board} robots={[]} takenEnergyCubes={new Set(['0,0'])} />)

    expect(markup.match(/data-energy-taken="true"/g)).toHaveLength(4)
    expect(markup).not.toContain('aria-label="Energy cube"')
    expect(markup).toContain('aria-label="Energy tile"')
  })
})
