import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { DATABASE_FILE_NAME, openDatabase } from '@/infra/database'

const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations', import.meta.url))

describe('the energy migration', () => {
  const dataDirs: string[] = []

  afterEach(() => {
    for (const dir of dataDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  function migrate(dataDir: string, migrationsDir = MIGRATIONS_DIR) {
    execFileSync('dbmate', [
      '--url', `sqlite:${resolve(dataDir, DATABASE_FILE_NAME)}`,
      '--migrations-dir', migrationsDir,
      '--no-dump-schema',
      'up',
    ], { stdio: 'pipe' })
  }

  it('gives a game saved before energy existed the starting five and a cube on every energy tile', () => {
    const dataDir = mkdtempSync(resolve(tmpdir(), 'robo-rally-'))
    dataDirs.push(dataDir)
    const beforeEnergyMigrations = resolve(dataDir, 'before-energy')
    mkdirSync(beforeEnergyMigrations)
    for (const migration of readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < '0015_')) {
      copyFileSync(resolve(MIGRATIONS_DIR, migration), resolve(beforeEnergyMigrations, migration))
    }
    migrate(dataDir, beforeEnergyMigrations)

    const before = openDatabase(dataDir)
    const map = before.prepare(`
      SELECT id, layout FROM map WHERE json_array_length(layout, '$.energySpaces') > 0 LIMIT 1
    `).get() as { id: string; layout: string }
    const { hex } = before.prepare('SELECT hex FROM color LIMIT 1').get() as { hex: string }
    const { id: designId } = before.prepare('SELECT id FROM robot_design LIMIT 1').get() as { id: string }
    before.prepare(`
      INSERT INTO game (id, name, map_id, status, created_at, updated_at, round_count)
      VALUES ('old-game', 'Before energy', ?, 'in_progress', 0, 0, 2)
    `).run(map.id)
    before.prepare(`
      INSERT INTO seat (player_id, game_id, user_id, username, color_hex, robot_design_id,
        position_x, position_y, orientation, last_checkpoint)
      VALUES ('old-player', 'old-game', 'user', 'name', ?, ?, 1, 2, 'NORTH', 0)
    `).run(hex, designId)
    before.close()

    migrate(dataDir)

    const after = openDatabase(dataDir)
    const tiles = (JSON.parse(map.layout) as { energySpaces: [number, number][] }).energySpaces
    expect(after.prepare("SELECT energy FROM seat WHERE player_id = 'old-player'").get()).toEqual({ energy: 5 })
    expect(after.prepare("SELECT x, y FROM energy_cube WHERE game_id = 'old-game' ORDER BY y, x").all())
      .toEqual(tiles.map(([x, y]) => ({ x, y })).sort((a, b) => a.y - b.y || a.x - b.x))
    after.close()
  })
})
