import type { Locator } from '@playwright/test'

// How far parallax and tile lift have moved a piece on screen, relative to the ground
// piece of its tile (ground never moves). The base parallax lives on the piece's plane
// and only the lift on the piece itself, so neither one's style shows the whole shift.
export function parallaxShift(piece: Locator): Promise<number> {
  return piece.evaluate((element) => {
    const tile = (element as HTMLElement | SVGElement).dataset.boardTile
    const ground = document.querySelector(
      `[data-board-layer="0"] [data-board-component="ground"][data-board-tile="${tile}"]`,
    )
    if (!ground) throw new Error(`No ground piece at ${tile}`)
    const centre = (box: DOMRect) => box.x + box.width / 2
    return centre(element.getBoundingClientRect()) - centre(ground.getBoundingClientRect())
  })
}
