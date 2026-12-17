import { describe, expect, it, vi } from 'vitest'
import { createLeave } from '../../../src/application/leave.ts'
import { assembly, browsing, connectedStore, inGame, inLobby, stubCommands, synced } from './testSupport.ts'

describe('leave', () => {
  it('leaves the lobby', async () => {
    const store = inLobby()
    const leave = vi.fn(async () => ({ outcome: 'LEFT' }) as const)

    await createLeave({ store, commands: stubCommands({ lobby: { leave } }) })()

    expect(store.state.membership.status).toBe('browsing')
  })

  it('detaches from the assembly rather than leaving it', async () => {
    const store = connectedStore(synced, { type: 'reopen-result', result: { outcome: 'ASSEMBLING', assembly } })
    const detach = vi.fn(async () => ({ outcome: 'DETACHED' }) as const)

    await createLeave({ store, commands: stubCommands({ assembly: { detach } }) })()

    expect(detach).toHaveBeenCalled()
    expect(store.state.membership.status).toBe('browsing')
  })

  it('leaves the game', async () => {
    const store = inGame()
    const leave = vi.fn(async () => ({ outcome: 'LEFT' }) as const)

    await createLeave({ store, commands: stubCommands({ game: { leave } }) })()

    expect(store.state.membership.status).toBe('browsing')
    expect(store.state.game.assignment).toBeNull()
  })

  it('treats a game that no longer exists as left', async () => {
    const store = inGame()
    const leave = vi.fn(async () => ({ outcome: 'GAME_NOT_FOUND' }) as const)

    await createLeave({ store, commands: stubCommands({ game: { leave } }) })()

    expect(store.state.membership.status).toBe('browsing')
  })

  it('asks where the player is when leaving fails', async () => {
    const store = inGame()
    const leave = vi.fn(async () => ({ outcome: 'INTERNAL_ERROR' }) as const)

    await createLeave({ store, commands: stubCommands({ game: { leave } }) })()

    expect(store.state.membership.status).toBe('resyncing')
  })

  it('asks where the player is when there is nothing to leave', async () => {
    const store = browsing()

    await createLeave({ store, commands: stubCommands() })()

    expect(store.state.membership.status).toBe('resyncing')
  })
})
