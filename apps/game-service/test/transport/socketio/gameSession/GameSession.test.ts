import { PROGRAMMING_DURATION_MS } from '@robo-rally/game-events'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { createBoard } from '@/domain/game/index'
import { createStandardTestGame } from '../../../fixtures.ts'
import type { GameSocketServer } from '@/transport/socketio/gameServer'
import { GameSession, UNATTENDED_GRACE_MS } from '@/transport/socketio/gameSession/GameSession'
import { EMPTY_MAP_LAYOUT, TEST_MAP_ID } from '../../../fixtures/boardLayouts.ts'
import { createTestSocketServer } from '../../../gameServerTestHelper.ts'
import { createFakeGameRepository } from '../../../repositoryTestHelper.ts'

describe('GameSession with nobody connected', () => {
  let io: GameSocketServer
  let session: GameSession
  let close: Mock

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    io = createTestSocketServer()
    session = new GameSession(io, () => {}, createStandardTestGame(createBoard(EMPTY_MAP_LAYOUT), 2), createFakeGameRepository(), TEST_MAP_ID)
    close = vi.fn()
    session.setHandlers({ onUnattended: close })
  })

  afterEach(() => {
    session.dispose()
    void io.close()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  function seatTwo(): readonly { userId: string; connectionId: string }[] {
    const seated = [0, 1].map((index) => ({ userId: `user-${index}`, connectionId: `connection-${index}` }))
    session.attach(seated.map(({ userId, connectionId }, index) => ({
      user: { userId, username: `Player ${index}` },
      player: session.game.players[index]!,
      robotDesignId: 'tank',
      colorHex: '#e55f5f',
      connectionId,
    })))
    return seated
  }

  it('stays in memory while anyone is still connected', () => {
    const [first] = seatTwo()

    session.markDisconnected(first!.userId, first!.connectionId)
    vi.advanceTimersByTime(UNATTENDED_GRACE_MS)

    expect(close).not.toHaveBeenCalled()
  })

  it('asks to be closed once every seat has lost its connection', () => {
    const seated = seatTwo()

    for (const { userId, connectionId } of seated) session.markDisconnected(userId, connectionId)

    vi.advanceTimersByTime(UNATTENDED_GRACE_MS - 1)
    expect(close).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(close).toHaveBeenCalledOnce()
  })

  it('stops asking when a player comes back before the deadline', () => {
    const seated = seatTwo()
    for (const { userId, connectionId } of seated) session.markDisconnected(userId, connectionId)

    vi.advanceTimersByTime(UNATTENDED_GRACE_MS / 2)
    session.reattach(seated[0]!.userId, seated[0]!.connectionId)._unsafeUnwrap()
    vi.advanceTimersByTime(UNATTENDED_GRACE_MS)

    expect(close).not.toHaveBeenCalled()
  })

  it('cannot fire into a game that has been disposed', () => {
    const seated = seatTwo()
    for (const { userId, connectionId } of seated) session.markDisconnected(userId, connectionId)

    session.dispose()
    vi.advanceTimersByTime(UNATTENDED_GRACE_MS)

    expect(close).not.toHaveBeenCalled()
  })
})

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
    session = new GameSession(io, () => {}, createStandardTestGame(createBoard(EMPTY_MAP_LAYOUT), 2), createFakeGameRepository(), TEST_MAP_ID)
    const seated = [0, 1].map((index) => ({ index, player: session.game.players[index]! }))
    session.attach(seated.map(({ index, player }) => ({
      user: { userId: `user-${index}`, username: `Player ${index}` },
      player,
      robotDesignId: 'tank',
      colorHex: '#e55f5f',
      connectionId: `connection-${index}`,
    })))
    const [submitter, waiter] = seated.map(({ player }) => player)
    const announce = session.submitProgram(submitter!, submitter!.hand.slice(0, 5).map((card) => card.id))._unsafeUnwrap()
    announce()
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
