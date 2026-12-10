import { mock } from 'node:test'
import './deterministic-random.mjs'
import { createMapRepository } from '../../game-service/dist/infra/MapRepository.js'

// The browser specs are choreographed against the test boards, which the picker
// retired. Offering them back is what keeps those specs on a known board.
mock.module('../../game-service/dist/infra/MapRepository.js', {
  cache: true,
  exports: {
    createMapRepository: (database) => {
      const repository = createMapRepository(database)
      return {
        ...repository,
        loadIndex: () => repository.loadIndex().map((entry) => ({ ...entry, retiredAt: null })),
      }
    },
  },
})

await import('../../game-service/dist/main.js')
