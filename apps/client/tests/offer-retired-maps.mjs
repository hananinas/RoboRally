import './deterministic-random.mjs'
import { offerRetiredMaps } from './map-repository-mock.mjs'

offerRetiredMaps()

await import('../../game-service/dist/main.js')
