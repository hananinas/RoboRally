import { describe, expect, it, vi } from 'vitest'
import { createSessionStore } from '../../../src/application/session.ts'
import { createResync } from '../../../src/application/resync.ts'
import { initialization, stubCommands, user } from './testSupport.ts'

const noWait = () => Promise.resolve()

function resyncing() {
  const store = createSessionStore()
  store.send({ type: 'connected', recovered: false })
  return store
}

describe('resync', () => {
  it('shows where the player is', async () => {
    const store = resyncing()
    const get = vi.fn(async () => ({ outcome: 'NO_MEMBERSHIP', user }) as const)

    await createResync({ store, commands: stubCommands({ membership: { get } }) },
      { reducedMotion: () => false, wait: noWait }).resync()

    expect(store.state.membership.status).toBe('browsing')
  })

  it('puts the player into the game they are found to be in, reading their motion preference', async () => {
    const store = resyncing()
    const get = vi.fn(async () => ({ outcome: 'IN_GAME', user, initialization }) as const)
    const reducedMotion = vi.fn(() => true)

    await createResync({ store, commands: stubCommands({ membership: { get } }) },
      { reducedMotion, wait: noWait }).resync()

    expect(reducedMotion).toHaveBeenCalled()
    expect(store.state.membership.status).toBe('in-game')
    expect(store.state.game.assignment).toEqual(initialization.assignment)
  })

  it('waits out a previous connection that is still closing', async () => {
    const store = resyncing()
    const get = vi.fn()
      .mockResolvedValueOnce({ outcome: 'ALREADY_HAS_MEMBERSHIP' })
      .mockResolvedValueOnce({ outcome: 'ALREADY_HAS_MEMBERSHIP' })
      .mockResolvedValueOnce({ outcome: 'NO_MEMBERSHIP', user })
    const wait = vi.fn(noWait)

    await createResync({ store, commands: stubCommands({ membership: { get } }) },
      { reducedMotion: () => false, wait }).resync()

    expect(get).toHaveBeenCalledTimes(3)
    expect(wait).toHaveBeenCalledWith(500)
    expect(store.state.membership.status).toBe('browsing')
  })

  it('gives up on a conflict after ten retries and reports it', async () => {
    const store = resyncing()
    const get = vi.fn(async () => ({ outcome: 'ALREADY_HAS_MEMBERSHIP' }) as const)

    await createResync({ store, commands: stubCommands({ membership: { get } }) },
      { reducedMotion: () => false, wait: noWait }).resync()

    expect(get).toHaveBeenCalledTimes(11)
    expect(store.state.membership.status).toBe('sync-failed')
  })

  it('stops retrying once the connection is lost', async () => {
    const store = resyncing()
    const get = vi.fn(async () => ({ outcome: 'ALREADY_HAS_MEMBERSHIP' }) as const)
    const wait = vi.fn(async () => { store.send({ type: 'disconnected' }) })

    await createResync({ store, commands: stubCommands({ membership: { get } }) },
      { reducedMotion: () => false, wait }).resync()

    expect(get).toHaveBeenCalledTimes(1)
    expect(store.state.busy).toBe(false)
  })

  it('reports a failed sync when the service does not answer', async () => {
    const store = resyncing()
    const get = vi.fn(() => Promise.reject(new Error('timeout')))

    await createResync({ store, commands: stubCommands({ membership: { get } }) },
      { reducedMotion: () => false, wait: noWait }).resync()

    expect(store.state.membership.status).toBe('sync-failed')
  })
})

describe('keepSynced', () => {
  it('asks as soon as the connection opens and again after each reconnection', async () => {
    const store = createSessionStore()
    const get = vi.fn(async () => ({ outcome: 'NO_MEMBERSHIP', user }) as const)
    const stop = createResync({ store, commands: stubCommands({ membership: { get } }) },
      { reducedMotion: () => false, wait: noWait }).keepSynced()
    expect(get).not.toHaveBeenCalled()

    store.send({ type: 'connected', recovered: false })
    await vi.waitFor(() => expect(store.state.membership.status).toBe('browsing'))
    store.send({ type: 'disconnected' })
    store.send({ type: 'connected', recovered: false })
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2))

    stop()
  })

  it('stops asking once stopped', () => {
    const store = createSessionStore()
    const get = vi.fn()
    createResync({ store, commands: stubCommands({ membership: { get } }) },
      { reducedMotion: () => false, wait: noWait }).keepSynced()()

    store.send({ type: 'connected', recovered: false })

    expect(get).not.toHaveBeenCalled()
  })
})
