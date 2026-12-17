import { describe, expect, it } from 'vitest'
import { afterStart, canRun, runCommand } from '../../../src/application/runCommand.ts'
import { createSessionStore } from '../../../src/application/session.ts'
import { browsing, connectedStore, inGame, settle } from './testSupport.ts'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('canRun', () => {
  it('needs a connection and no command in flight', () => {
    expect(canRun(createSessionStore())).toBe(false)
    const store = connectedStore()
    expect(canRun(store)).toBe(true)
    store.send({ type: 'command-started' })
    expect(canRun(store)).toBe(false)
  })
})

describe('runCommand', () => {
  it('is busy while the command awaits its answer, and applies the answer', async () => {
    const store = browsing()
    const answer = deferred<undefined>()

    const running = runCommand(store, () => answer.promise.then(() => ({ type: 'left' }) as const))
    expect(store.state.busy).toBe(true)
    answer.resolve(undefined)
    await running

    expect(store.state.busy).toBe(false)
  })

  it('applies every event of the answer in order, and says the answer arrived', async () => {
    const store = browsing()
    const heard: string[] = []
    store.subscribe(({ event }) => heard.push(event.type))

    const answered = await runCommand(store, async () => [{ type: 'left' }, { type: 'sync-requested' }])

    expect(answered).toBe(true)
    expect(heard).toEqual(['command-started', 'left', 'sync-requested', 'command-finished'])
  })

  it('says the answer did not arrive when the command fails, is stale, or may not run', async () => {
    const failing = browsing()
    expect(await runCommand(failing, () => Promise.reject(new Error('timeout')))).toBe(false)

    const stale = browsing()
    const running = runCommand(stale, async () => { await settle(); return { type: 'left' } })
    stale.send({ type: 'disconnected' })
    expect(await running).toBe(false)

    expect(await runCommand(createSessionStore(), () => Promise.resolve(undefined))).toBe(false)
  })

  it('does not start a second command while one is in flight', async () => {
    const store = browsing()
    const first = deferred<undefined>()
    let started = 0
    const operation = () => { started += 1; return first.promise }

    const running = runCommand(store, operation)
    await runCommand(store, operation)
    first.resolve(undefined)
    await running

    expect(started).toBe(1)
  })

  it('does not run while disconnected', async () => {
    const store = createSessionStore()
    let started = false

    await runCommand(store, () => { started = true; return Promise.resolve(undefined) })

    expect(started).toBe(false)
  })

  it('drops the answer when the connection was lost meanwhile, and leaves the next command alone', async () => {
    const store = browsing()
    const stale = deferred<undefined>()
    const running = runCommand(store, () => stale.promise.then(() => ({ type: 'left' }) as const))

    store.send({ type: 'disconnected' })
    store.send({ type: 'connected', recovered: false })
    const next = deferred<undefined>()
    const nextRunning = runCommand(store, () => next.promise)
    stale.resolve(undefined)
    await running

    expect(store.state.busy).toBe(true)
    next.resolve(undefined)
    await nextRunning
    expect(store.state.busy).toBe(false)
    expect(store.state.membership.status).not.toBe('browsing')
  })

  it('asks the service where the player is when a command gets no answer', async () => {
    const store = browsing()

    await runCommand(store, () => Promise.reject(new Error('timeout')))

    expect(store.state.membership.status).toBe('resyncing')
    expect(store.state.busy).toBe(false)
  })

  it('reports a failed sync instead of asking again', async () => {
    const store = connectedStore()

    await runCommand(store, () => Promise.reject(new Error('timeout')), 'report-timeout')

    expect(store.state.membership.status).toBe('sync-failed')
  })

  it('leaves the game alone when a start gets no answer but the game has started', async () => {
    const store = inGame()
    const before = store.state.membership

    await runCommand(store, async () => { await settle(); throw new Error('timeout') }, 'resync-unless-in-game')

    expect(store.state.membership).toBe(before)
  })
})

describe('afterStart', () => {
  it('asks where the player is once the game has started, unless they are already in it', () => {
    expect(afterStart(browsing(), 'STARTED')).toEqual({ type: 'sync-requested' })
    expect(afterStart(inGame(), 'STARTED')).toBeUndefined()
  })

  it('asks where the player is when they are no longer a member', () => {
    expect(afterStart(browsing(), 'NOT_A_MEMBER')).toEqual({ type: 'sync-requested' })
  })

  it('reports any other outcome as an error', () => {
    expect(afterStart(browsing(), 'NOT_OWNER')).toEqual({ type: 'error', error: 'NOT_OWNER' })
  })
})
