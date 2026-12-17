import { describe, expect, it, vi } from 'vitest'
import { createCommands } from '../../../src/transport/commands.ts'
import { ACKNOWLEDGEMENT_TIMEOUT_MS, type GameSocket } from '../../../src/transport/socket.ts'

function fakeSocket(reply: () => Promise<unknown>) {
  const emitWithAck = vi.fn(reply)
  const timeout = vi.fn(() => ({ emitWithAck }))
  return { socket: { timeout } as unknown as GameSocket, timeout, emitWithAck }
}

describe('commands', () => {
  it('sends each command under its wire name with the acknowledgement timeout', async () => {
    const { socket, timeout, emitWithAck } = fakeSocket(() => Promise.resolve({ outcome: 'ACCEPTED' }))

    await expect(createCommands(socket).game.vote('proposal-1', true)).resolves.toEqual({ outcome: 'ACCEPTED' })

    expect(timeout).toHaveBeenCalledWith(ACKNOWLEDGEMENT_TIMEOUT_MS)
    expect(emitWithAck).toHaveBeenCalledWith('game.vote', { proposalId: 'proposal-1', inFavour: true })
  })

  it('rejects when no acknowledgement arrives', async () => {
    const { socket } = fakeSocket(() => Promise.reject(new Error('operation has timed out')))

    await expect(createCommands(socket).upgrade.done()).rejects.toThrow('timed out')
  })

  it('leaves out the colour when none is chosen', async () => {
    const { socket, emitWithAck } = fakeSocket(() => Promise.resolve({ outcome: 'ROBOT_SELECTED' }))
    const { lobby } = createCommands(socket)

    await lobby.selectRobot('hammer-bot')
    await lobby.selectRobot('hammer-bot', '#aabbcc')

    expect(emitWithAck).toHaveBeenNthCalledWith(1, 'lobby.selectRobot', { robotDesignId: 'hammer-bot' })
    expect(emitWithAck).toHaveBeenNthCalledWith(2, 'lobby.selectRobot', { robotDesignId: 'hammer-bot', colorHex: '#aabbcc' })
  })
})
