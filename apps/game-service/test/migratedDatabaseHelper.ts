import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { DatabaseSync } from 'node:sqlite'
import { DATABASE_FILE_NAME, openDatabase } from '@/infra/database'

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations', import.meta.url))

export type MigratedDatabase = Readonly<{
  database: DatabaseSync
  close: () => void
}>

export function createMigratedDatabase(): MigratedDatabase {
  const dataDir = mkdtempSync(resolve(tmpdir(), 'robo-rally-'))
  execFileSync('dbmate', [
    '--url', `sqlite:${resolve(dataDir, DATABASE_FILE_NAME)}`,
    '--migrations-dir', MIGRATIONS_DIR,
    '--no-dump-schema',
    'up',
  ], { stdio: 'pipe' })
  const database = openDatabase(dataDir)
  return {
    database,
    close: () => {
      database.close()
      rmSync(dataDir, { recursive: true, force: true })
    },
  }
}
