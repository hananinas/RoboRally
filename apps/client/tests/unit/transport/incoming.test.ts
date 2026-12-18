import { describe, expect, it, vi } from 'vitest'
import type { ServerEvent } from '../../../src/domain/serverEvent.ts'
import { subscribeToConnection, subscribeToServerEvents } from '../../../src/transport/incoming.ts'
import type { GameSocket } from '../../../src/transport/socket.ts'

function fakeSocket(connected = true) {
  let listener: ((name: string, payload: unknown) => void) | null = null
  const socket = {
    connected,
    onAny: (added: typeof listener) => { listener = added },
    offAny: (removed: typeof listener) => { if (removed === listener) listener = null },
  }
  return {
    socket: socket as unknown as GameSocket,
    receive: (name: string, payload: unknown) => listener?.(name, payload),
    isListening: () => listener !== null,
    setConnected: (value: boolean) => { socket.connected = value },
  }
}

describe('subscribeToServerEvents', () => {
  it('delivers a server event as its wire name, payload and the motion setting', () => {
    const { socket, receive } = fakeSocket()
    const deliver = vi.fn<(event: ServerEvent) => void>()
    subscribeToServerEvents(socket, deliver, () => true)

    receive('game.votesChanged', { gameId: 'game-1', proposals: [] })

    expect(deliver).toHaveBeenCalledWith({
      type: 'game.votesChanged', payload: { gameId: 'game-1', proposals: [] }, reducedMotion: true,
    })
  })

  it('ignores names the server contract does not define', () => {
    const { socket, receive } = fakeSocket()
    const deliver = vi.fn()
    subscribeToServerEvents(socket, deliver, () => false)

    receive('toString', {})
    receive('game.unknown', {})

    expect(deliver).not.toHaveBeenCalled()
  })

  it('drops events that arrive while disconnected', () => {
    const fake = fakeSocket()
    const deliver = vi.fn()
    subscribeToServerEvents(fake.socket, deliver, () => false)
    fake.setConnected(false)

    fake.receive('game.aborted', { gameId: 'game-1' })

    expect(deliver).not.toHaveBeenCalled()
  })

  it('stops delivering once unsubscribed', () => {
    const fake = fakeSocket()
    const stop = subscribeToServerEvents(fake.socket, vi.fn(), () => false)

    stop()

    expect(fake.isListening()).toBe(false)
  })
})

describe('subscribeToConnection', () => {
  function connectionSocket(recovered = false) {
    const handlers = new Map<string, (...args: unknown[]) => void>()
    const socket = {
      recovered,
      on: (name: string, handler: (...args: unknown[]) => void) => { handlers.set(name, handler) },
      off: (name: string, handler: unknown) => { if (handlers.get(name) === handler) handlers.delete(name) },
    }
    return { socket: socket as unknown as GameSocket, emit: (name: string, ...args: unknown[]) => handlers.get(name)?.(...args), handlers }
  }

  it('reports connects with the recovery flag, disconnects and failure reasons', () => {
    const { socket, emit } = connectionSocket(true)
    const listener = { connected: vi.fn(), disconnected: vi.fn(), failed: vi.fn() }
    subscribeToConnection(socket, listener)

    emit('connect')
    emit('disconnect', 'transport close')
    emit('connect_error', new Error('USER_ALREADY_IN_GAME'))

    expect(listener.connected).toHaveBeenCalledWith(true)
    expect(listener.disconnected).toHaveBeenCalledOnce()
    expect(listener.failed).toHaveBeenCalledWith('USER_ALREADY_IN_GAME')
  })

  it('ignores the changes nobody listens for and stops once unsubscribed', () => {
    const { socket, emit, handlers } = connectionSocket()
    const stop = subscribeToConnection(socket, {})

    expect(() => { emit('connect'); emit('disconnect'); emit('connect_error', new Error('x')) }).not.toThrow()
    stop()

    expect(handlers.size).toBe(0)
  })
})
