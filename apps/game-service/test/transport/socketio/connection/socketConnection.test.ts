import { describe, expect, it } from 'vitest'
import { requireSocket } from '@/transport/socketio/connection/socketConnection'
import type { GameSocketServer } from '@/transport/socketio/gameServer'

const io = {
  sockets: {
    sockets: new Map([
      ['connection-1', { id: 'connection-1', connected: true }],
      ['closing', { id: 'closing', connected: false }],
    ]),
  },
} as unknown as GameSocketServer

describe('requireSocket', () => {
  it('hands back an open connection', () => {
    expect(requireSocket(io, 'connection-1')._unsafeUnwrap().id).toBe('connection-1')
  })

  it('refuses a closed connection or a forgotten one', () => {
    expect(requireSocket(io, 'closing')._unsafeUnwrapErr()).toBe('NOT_CONNECTED')
    expect(requireSocket(io, 'forgotten')._unsafeUnwrapErr()).toBe('NOT_CONNECTED')
  })
})
