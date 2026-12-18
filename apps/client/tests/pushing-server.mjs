import './deterministic-random.mjs'
import { offerRetiredMaps } from './map-repository-mock.mjs'

// Controlled row for browser tests; all gameplay uses the real service and the
// real test-map. Clear of every pit/wall, with room to push two tiles west.
const ROW_Y = 13
const COLUMNS = [6, 5, 4]

offerRetiredMaps((layout) => ({
  ...layout,
  startTiles: [
    ...COLUMNS.map((x) => [x, ROW_Y]),
    ...layout.startTiles.slice(COLUMNS.length),
  ],
}))

await import('../../game-service/dist/main.js')
