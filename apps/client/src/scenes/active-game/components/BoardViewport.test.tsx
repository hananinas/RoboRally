import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import BoardViewport from './BoardViewport.tsx'
import { DEMO_BOARD, DEMO_ROBOTS } from '../board/demoBoard.ts'
import { rectangularBoard } from '../board/testBoards.ts'

describe('BoardViewport robot sprites', () => {
  it('renders the selected fork-clamp asset layers on the game board', () => {
    const forkClamp = { ...DEMO_ROBOTS[1]!, robotSpriteId: 'fork-clamp', angle: 0 }
    const markup = renderToStaticMarkup(<BoardViewport board={DEMO_BOARD} robots={[forkClamp]} />)

    expect(markup).toContain('data-robot-sprite-id="fork-clamp"')
    expect(markup).toContain('viewBox="0 0 84 84"')
    expect(markup).toContain('d="M-15 15 C-31 10 -32 -12 -21 -26')
  })

  it('renders tank asset layers inline for players who keep the default sprite', () => {
    const tank = { ...DEMO_ROBOTS[0]!, angle: 0 }
    const markup = renderToStaticMarkup(<BoardViewport board={DEMO_BOARD} robots={[tank]} />)

    expect(markup.match(/data-robot-sprite-id="tank"/g)).toHaveLength(8)
    expect(markup).toMatch(/<svg[^>]*data-robot-sprite-id="tank"[^>]*>[\s\S]*?<rect x="5.5901" y="27.0000" width="14.1890"/)
  })
})

describe('BoardViewport energy spaces', () => {
  it('draws the energy sprites, with a cube only where one is left', () => {
    const board = rectangularBoard(2, 1, { energySpaces: [{ x: 0, y: 0, energyCube: true }, { x: 1, y: 0, energyCube: false }] })
    const markup = renderToStaticMarkup(<BoardViewport board={board} robots={[]} />)

    expect(markup).toContain('<symbol id="energyCube4"')
    expect(markup.match(/aria-label="Energy space"/g)).toHaveLength(2)
    expect(markup.match(/aria-label="Energy cube"/g)).toHaveLength(1)
    expect(markup).toMatch(/data-board-component="energyCube4"[^>]*data-board-tile="0,0"/)
  })

  it('fades out a cube that a robot has taken and stops announcing it', () => {
    const board = rectangularBoard(1, 1, { energySpaces: [{ x: 0, y: 0, energyCube: true }] })
    const markup = renderToStaticMarkup(<BoardViewport board={board} robots={[]} takenEnergyCubes={new Set(['0,0'])} />)

    expect(markup.match(/data-energy-taken="true"/g)).toHaveLength(4)
    expect(markup).not.toContain('aria-label="Energy cube"')
    expect(markup).toContain('aria-label="Energy space"')
  })
})
