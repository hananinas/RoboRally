import { vi } from 'vitest'
import type { GameRepository } from '@/infra/GameRepository'

// Socket-level tests care that a write was asked for, not what SQL it becomes;
// GameRepository.test.ts covers the SQL against a migrated database.
export function createFakeGameRepository() {
  return {
    requireSeat: vi.fn(),
    loadGame: vi.fn(),
    saveRound: vi.fn(),
    saveFinished: vi.fn(),
    saveAbandoned: vi.fn(),
    saveAborted: vi.fn(),
    markPlayerLeft: vi.fn(),
  } satisfies GameRepository
}
