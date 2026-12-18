import './deterministic-random.mjs'
import { offerRetiredMaps } from './map-repository-mock.mjs'
import { Direction } from '../../game-service/dist/domain/game/spatial.js'

// The stored test-map has no lasers, and a stored layout cannot change. Fit it
// with a few of each strength so specs can watch the beams fire.
offerRetiredMaps((layout) => ({
  ...layout,
  boardLasers: [
    { at: [2, 8], direction: Direction.SOUTH, beams: 1 },
    { at: [10, 5], direction: Direction.NORTH, beams: 2 },
    { at: [15, 10], direction: Direction.WEST, beams: 3 },
    { at: [0, 7], direction: Direction.EAST, beams: 2 },
  ],
}))

await import('../../game-service/dist/main.js')
