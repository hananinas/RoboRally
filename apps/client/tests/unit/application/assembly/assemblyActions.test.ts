import { describe, expect, it, vi } from 'vitest'
import { createAssemblyActions } from '../../../../src/application/assembly/assemblyActions.ts'
import { assembly, browsing, connectedStore, gameId, stubCommands, synced } from '../testSupport.ts'

describe('reopen', () => {
  it('shows the assembly it reopened', async () => {
    const store = browsing()
    const reopen = vi.fn(async () => ({ outcome: 'ASSEMBLING', assembly }) as const)

    await createAssemblyActions({ store, commands: stubCommands({ assembly: { reopen } }) }).reopen(gameId)

    expect(reopen).toHaveBeenCalledWith(gameId)
    expect(store.state.membership).toMatchObject({ status: 'in-assembly', assembly })
  })

  it('does nothing while disconnected', async () => {
    const store = browsing()
    store.send({ type: 'disconnected' })
    const reopen = vi.fn()

    await createAssemblyActions({ store, commands: stubCommands({ assembly: { reopen } }) }).reopen(gameId)

    expect(reopen).not.toHaveBeenCalled()
  })
})

describe('start', () => {
  const assembling = () => connectedStore(synced, { type: 'reopen-result', result: { outcome: 'ASSEMBLING', assembly } })

  it('asks where the player is once the game has started', async () => {
    const store = assembling()
    const start = vi.fn(async () => ({ outcome: 'STARTED' }) as const)

    await createAssemblyActions({ store, commands: stubCommands({ assembly: { start } }) }).start([])

    expect(store.state.membership.status).toBe('resyncing')
  })

  it('shows why the game could not start', async () => {
    const store = assembling()
    const start = vi.fn(async () => ({ outcome: 'MEMBER_RECONNECTING' }) as const)

    await createAssemblyActions({ store, commands: stubCommands({ assembly: { start } }) }).start([])

    expect(store.state.membership).toMatchObject({ status: 'in-assembly', error: 'MEMBER_RECONNECTING' })
  })

  it('resumes without the seat-holders the owner chose to leave out', async () => {
    const store = assembling()
    const start = vi.fn(async () => ({ outcome: 'ROSTER_CHANGED' }) as const)

    await createAssemblyActions({ store, commands: stubCommands({ assembly: { start } }) }).start(['u2'])

    expect(start).toHaveBeenCalledWith(['u2'])
    expect(store.state.membership).toMatchObject({ status: 'in-assembly', error: 'ROSTER_CHANGED' })
  })

  it('does nothing outside an assembly', async () => {
    const store = browsing()
    const start = vi.fn()

    await createAssemblyActions({ store, commands: stubCommands({ assembly: { start } }) }).start([])

    expect(start).not.toHaveBeenCalled()
  })
})
