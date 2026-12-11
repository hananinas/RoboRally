import type { BoardLayout, Rectangle } from '@/domain/game/index'
import { Direction } from '@/domain/game/spatial'
import { Integer, PositiveInteger, UnsignedInteger } from '@/numbers'

function wholeGrid(width: number, height: number): Rectangle {
  return {
    x: UnsignedInteger(0),
    y: UnsignedInteger(0),
    width: PositiveInteger(width),
    height: PositiveInteger(height),
  }
}

const { NORTH: N, WEST: W, SOUTH: S, EAST: E } = Direction

// The ids the 0003 migration seeds. MapRepository.test.ts asserts that the
// layouts stored under them build the very same boards as the ones here.
export const EMPTY_MAP_ID = 'b5d60245-1b28-4970-ab36-4ed34ea6f621'
export const TEST_MAP_ID = 'd04a8035-abc8-4a5e-bffb-18f968043095'

export const EMPTY_MAP_LAYOUT = {
  area: [wholeGrid(21, 15)],
  antenna: { x: Integer(10), y: Integer(0), angle: Math.PI / 2 },
  rebootTiles: [
    { at: [3, 3], direction: E },
    { at: [17, 3], direction: W },
    { at: [3, 11], direction: E },
    { at: [17, 11], direction: W },
  ],
  walls: [],
  startTiles: [[10, 7], [9, 7], [8, 7], [7, 7], [6, 7], [5, 7]],
  checkpoints: [[10, 6], [8, 9]],
} as const satisfies BoardLayout

export const TEST_MAP_LAYOUT = {
  area: [wholeGrid(16, 15)],
  pits: [[3, 3], [13, 4], [12, 7], [15, 9], [5, 10], [12, 11]],
  gears: [
    { at: [9, 6], rotation: 'CLOCKWISE' },
    { at: [11, 8], rotation: 'COUNTERCLOCKWISE' },
  ],
  conveyors: [
    // Conveyor loop
    { at: [4, 7], speed: 1, layout: 'from-right', direction: E },
    { at: [5, 7], speed: 1, layout: 'straight', direction: E },
    { at: [6, 7], speed: 1, layout: 'from-right', direction: S },

    { at: [6, 8], speed: 1, layout: 'straight', direction: S },

    { at: [6, 9], speed: 1, layout: 'from-right', direction: W },
    { at: [5, 9], speed: 1, layout: 'straight', direction: W },
    { at: [4, 9], speed: 1, layout: 'from-right', direction: N },

    { at: [4, 8], speed: 1, layout: 'straight', direction: N },
  ],
  rebootTiles: [
    { at: [13, 2], direction: W },
    { at: [2, 6], direction: E },
    { at: [10, 10], direction: W },
    { at: [2, 13], direction: E },
  ],
  antenna: { x: Integer(10), y: Integer(0), angle: Math.PI / 2 },
  checkpoints: [[10, 6], [8, 9]],
  startTiles: [[8, 7], [3, 8], [10, 13], [1, 4], [10, 3], [5, 12]],
  walls: [
    // TEST written top left corner of map
    { at: [1, 1], directions: [N, E] },
    { at: [1, 2], directions: [E] },
    { at: [2, 1], directions: [N] },
    { at: [4, 1], directions: [N, W] },
    { at: [4, 2], directions: [N, W, S] },
    { at: [6, 1], directions: [N, W, S] },
    { at: [6, 2], directions: [S, E] },
    { at: [8, 1], directions: [N, E] },
    { at: [8, 2], directions: [E] },
    { at: [9, 1], directions: [N] },

    // Wall blocking test in front of robots
    // Can check if wall on current tile, on next tile or on both blocks movement
    { at: [8, 5], directions: [S] },
    { at: [7, 6], directions: [N] },
    { at: [6, 5], directions: [S] },
    { at: [6, 6], directions: [N] },

    // Walls leading to a dead end below the robot spawn area
    { at: [8, 10], directions: [W, E] },
    { at: [8, 11], directions: [W, E] },
    { at: [8, 12], directions: [W, S, E] },

    // Showcase of all the different wall configurations on the right side of the map
    { at: [12, 0], directions: [] },
    { at: [12, 1], directions: [N] },
    { at: [12, 2], directions: [W] },
    { at: [12, 3], directions: [S] },
    { at: [12, 5], directions: [E] },
    { at: [12, 7], directions: [N, W] },
    { at: [12, 9], directions: [W, S] },
    { at: [12, 11], directions: [S, E] },
    { at: [12, 13], directions: [N, E] },
    { at: [14, 1], directions: [N, W, S, E] },
    { at: [14, 3], directions: [N, S] },
    { at: [14, 5], directions: [W, E] },
    { at: [14, 7], directions: [W, S, E] },
    { at: [14, 9], directions: [N, S, E] },
    { at: [14, 11], directions: [N, W, S] },
    { at: [14, 13], directions: [N, W, E] },

    // Loss
    { at: [1, 10], directions: [W] },
    { at: [3, 10], directions: [W, E] },
    { at: [1, 12], directions: [W, E] },
    { at: [3, 12], directions: [W, S] },
  ],
} as const satisfies BoardLayout

export const BOARD_LAYOUTS = {
  [EMPTY_MAP_ID]: { name: 'Empty Map', layout: EMPTY_MAP_LAYOUT },
  [TEST_MAP_ID]: { name: 'Test Map', layout: TEST_MAP_LAYOUT },
} as const
