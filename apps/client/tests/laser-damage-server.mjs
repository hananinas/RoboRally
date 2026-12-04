import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import './deterministic-random.mjs'

// Seed the browser fixture's temporary database so the real catalog, game
// service and clients all load the same reproducible two-player course.
const db = new DatabaseSync(join(process.env.GAME_DATA_DIR, 'robo-rally.db'))
const empty = db.prepare("SELECT layout, icon FROM maps WHERE name = 'Empty Map'").get()
const layout = {
  ...JSON.parse(empty.layout),
  startTiles: [[6, 8], [6, 10]],
  boardLasers: [{ at: [9, 6], direction: 'WEST', beams: 2 }],
  walls: [{ at: [4, 6], directions: ['EAST'] }],
}
db.prepare('INSERT INTO maps(id, name, icon, layout) VALUES (?, ?, ?, ?)')
  .run(randomUUID(), 'Laser Demo', empty.icon, JSON.stringify(layout))
db.close()

await import('../../game-service/dist/main.js')
