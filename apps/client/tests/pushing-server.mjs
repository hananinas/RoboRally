import { mock } from 'node:test'
import './deterministic-random.mjs'
import { createMapRepository } from '../../game-service/dist/infra/MapRepository.js'

// Controlled row for browser tests; all gameplay uses the real service and the
// real test-map. Clear of every pit/wall. The pusher at x=6 can push the robot
// at x=5 one tile west, but the robot at x=3 is then behind it, so the next step
// is blocked (issue #273: PUSH_LIMIT = 1).
const ROW_Y = 13
const COLUMNS = [6, 5, 3]

mock.module('../../game-service/dist/infra/MapRepository.js', {
  cache: true,
  exports: {
    createMapRepository: (database) => {
      const repository = createMapRepository(database)
      return {
        ...repository,
        // Offers the retired test boards too: these specs race on the test map.
        loadIndex: () => repository.loadIndex().map((entry) => ({ ...entry, retiredAt: null })),
        load: (id) => repository.load(id).map((content) => ({
          ...content,
          layout: {
            ...content.layout,
            startTiles: [
              ...COLUMNS.map((x) => [x, ROW_Y]),
              ...content.layout.startTiles.slice(COLUMNS.length),
            ],
          },
        })),
      }
    },
  },
})

await import('../../game-service/dist/main.js')
