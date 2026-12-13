import { mock } from 'node:test'
import { createMapRepository } from '../../game-service/dist/infra/MapRepository.js'

// The browser specs are choreographed against the test boards, which the picker
// retired. Offering them back is what keeps those specs on a known board. A spec
// that needs a different starting position passes a layout patch.
export function offerRetiredMaps(patchLayout = (layout) => layout) {
  mock.module('../../game-service/dist/infra/MapRepository.js', {
    cache: true,
    exports: {
      createMapRepository: (database) => {
        const repository = createMapRepository(database)
        return {
          ...repository,
          loadIndex: () => repository.loadIndex().map((entry) => ({ ...entry, retiredAt: null })),
          load: (id) => repository.load(id).map((content) => ({ ...content, layout: patchLayout(content.layout) })),
        }
      },
    },
  })
}
