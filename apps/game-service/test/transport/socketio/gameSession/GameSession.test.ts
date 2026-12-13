import { PROGRAMMING_DURATION_MS } from '@robo-rally/game-events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBoard, createGame } from '@/domain/game/index'
import type { GameSocket, GameSocketServer } from '@/transport/socketio/gameServer'
import { GameSession } from '@/transport/socketio/gameSession/GameSession'
import { EMPTY_MAP_LAYOUT, TEST_MAP_ID } from '../../../fixtures/boardLayouts.ts'
import { createTestSocketServer } from '../../../gameServerTestHelper.ts'
import { createFakeGameRepository } from '../../../repositoryTestHelper.ts'

describe('GameSession at the programming deadline', () => {
  let io: GameSocketServer
  let session: GameSession

  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }))

  afterEach(() => {
    session.dispose()
    void io.close()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  // One player submits and the other does not, so the round stays open and the timer runs.
  function startProgramming() {
    io = createTestSocketServer()
    session = new GameSession(io, createGame(createBoard(EMPTY_MAP_LAYOUT), 'Deadline game'), createFakeGameRepository(), TEST_MAP_ID)
    const seated = [0, 1].map((index) => ({ index, player: session.game.addPlayer()._unsafeUnwrap() }))
    session.attach(seated.map(({ index, player }) => ({
      user: { userId: `user-${index}`, username: `Player ${index}` },
      player,
      robotDesignId: 'tank',
      colorHex: '#e55f5f',
      socket: { id: `connection-${index}`, join: vi.fn() } as unknown as GameSocket,
    })))
    const [submitter, waiter] = seated.map(({ player }) => player)
    session.game.submitProgram(submitter.id, submitter.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()
    session.noteProgramSubmitted()
    return { submitter, waiter }
  }

  it('completes every program and closes the timer when the deadline passes', () => {
    const { waiter } = startProgramming()
    expect(session.publicState().programmingTimer).toMatchObject({ status: 'RUNNING' })
    expect(session.game.hasSubmittedProgram(waiter.id)).toBe(false)

    vi.advanceTimersByTime(PROGRAMMING_DURATION_MS)

    expect(session.publicState().programmingTimer).toEqual({ status: 'CLOSED' })
    expect(session.game.hasSubmittedProgram(waiter.id)).toBe(true)
    expect(session.game.aborted).toBe(false)
  })

  it('finalizes saved register selections at the deadline while paused', () => {
    const { waiter } = startProgramming()
    const dealt = [...waiter.hand]
    session.game.updateRegisters(waiter.id, [null, dealt[8].id, null, dealt[0].id, null])._unsafeUnwrap()
    session.game.pause()._unsafeUnwrap()

    vi.advanceTimersByTime(PROGRAMMING_DURATION_MS)

    expect(session.game.aborted).toBe(false)
    expect(session.game.hasSubmittedProgram(waiter.id)).toBe(true)
    expect(waiter.registers.slots[1]).toBe(dealt[8])
    expect(waiter.registers.slots[3]).toBe(dealt[0])
    expect(waiter.registers.slots.every((card) => card !== null)).toBe(true)
  })

  it('keeps the deadline from firing into a disposed session', () => {
    const { waiter } = startProgramming()

    session.dispose()
    vi.advanceTimersByTime(PROGRAMMING_DURATION_MS)

    expect(session.game.hasSubmittedProgram(waiter.id)).toBe(false)
    expect(session.game.aborted).toBe(false)
  })
})
