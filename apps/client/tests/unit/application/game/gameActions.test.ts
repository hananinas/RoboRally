import type { Card, GameInitialization } from '@robo-rally/game-events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGameActions } from '../../../../src/application/game/gameActions.ts'
import { gameId, initialization, settle, stubCommands, user } from '../testSupport.ts'
import { createSessionStore, type SessionStore } from '../../../../src/application/session.ts'

const cards: readonly Card[] = [
  { id: '10000000-0000-4000-8000-000000000001', instruction: 'MOVE_1' },
  { id: '10000000-0000-4000-8000-000000000002', instruction: 'TURN_LEFT' },
  { id: '10000000-0000-4000-8000-000000000003', instruction: 'MOVE_2' },
  { id: '10000000-0000-4000-8000-000000000004', instruction: 'TURN_RIGHT' },
  { id: '10000000-0000-4000-8000-000000000005', instruction: 'U_TURN' },
  { id: '10000000-0000-4000-8000-000000000006', instruction: 'BACK_UP' },
]
const emptyRegisters = [{ status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }] as const
const player = {
  playerId: initialization.assignment.playerId, lastCheckpoint: 0, energy: 0, upgrades: [], username: user.username,
  connected: true, programSubmitted: false, upgradeDone: false, registers: emptyRegisters,
}
const programming: GameInitialization = {
  ...initialization,
  state: { ...initialization.state, players: [player] },
  hand: cards,
}
const decisionGroup = {
  id: 'group-1', playerId: initialization.assignment.playerId,
  decisions: [{ id: 'decision-1', kind: 'damage', registerIndex: 0, instruction: 'SPAM', options: ['SPAM', 'WORM'] }],
} as const
const decisions = { groupId: 'group-1', answers: [{ decisionId: 'decision-1', option: 'WORM' }] } as const

const accepted = async () => ({ outcome: 'ACCEPTED' }) as const

function inGame(init: GameInitialization = programming): SessionStore {
  const store = createSessionStore()
  store.send({ type: 'connected', recovered: false })
  store.send({ type: 'membership-result', result: { outcome: 'IN_GAME', user, initialization: init } })
  return store
}

function fillRegisters(store: SessionStore) {
  cards.slice(0, 5).forEach((card, registerIndex) => {
    store.send({ type: 'place', cardId: card.id, registerIndex })
  })
}

afterEach(() => { vi.restoreAllMocks() })

describe('registers', () => {
  it('saves the registers after each edit and then marks them saved', async () => {
    const store = inGame()
    const updateRegisters = vi.fn(accepted)
    createGameActions({ store, commands: stubCommands({ game: { updateRegisters } }) }).keepInStep()

    store.send({ type: 'place', cardId: cards[0].id, registerIndex: 1 })

    expect(updateRegisters).toHaveBeenCalledWith([null, cards[0].id, null, null, null])
    expect(store.state.game.registersUnsaved).toBe(true)
    await settle()
    expect(store.state.game.registersUnsaved).toBe(false)
    expect(store.state.game.error).toBeNull()
  })

  it.each([
    ['rejects the registers', () => Promise.resolve({ outcome: 'INVALID_PROGRAM' } as const)],
    ['does not answer', () => Promise.reject(new Error('timeout'))],
  ])('tells the player when the service %s', async (_, updateRegisters) => {
    const store = inGame()
    createGameActions({ store, commands: stubCommands({ game: { updateRegisters: vi.fn(updateRegisters) } }) }).keepInStep()

    store.send({ type: 'place', cardId: cards[0].id, registerIndex: 1 })
    await settle()

    expect(store.state.game.registersUnsaved).toBe(true)
    expect(store.state.game.error).toMatch(/Could not save your register selection/)
  })

  it('does not tell the player about a failure that arrives after the connection was lost', async () => {
    const store = inGame()
    const updateRegisters = vi.fn(async () => { await settle(); throw new Error('timeout') })
    createGameActions({ store, commands: stubCommands({ game: { updateRegisters } }) }).keepInStep()

    store.send({ type: 'place', cardId: cards[0].id, registerIndex: 1 })
    store.send({ type: 'disconnected' })
    await settle()
    await settle()

    expect(store.state.game.error).not.toMatch(/Could not save/)
  })

  it('does not save while disconnected', () => {
    const store = inGame()
    store.send({ type: 'disconnected' })
    const updateRegisters = vi.fn(accepted)
    createGameActions({ store, commands: stubCommands({ game: { updateRegisters } }) }).keepInStep()

    store.send({ type: 'place', cardId: cards[0].id, registerIndex: 1 })

    expect(updateRegisters).not.toHaveBeenCalled()
  })

  it('does not save after the actions stopped watching', () => {
    const store = inGame()
    const updateRegisters = vi.fn(accepted)
    createGameActions({ store, commands: stubCommands({ game: { updateRegisters } }) }).keepInStep()()

    store.send({ type: 'place', cardId: cards[0].id, registerIndex: 1 })

    expect(updateRegisters).not.toHaveBeenCalled()
  })
})

describe('programming clock', () => {
  const running = { status: 'RUNNING', deadline: 5000 } as const
  const startTimer = (store: SessionStore) => store.send({
    type: 'program.timerChanged', payload: { gameId, timer: running, serverTime: 2000 },
  })

  it('places the deadline on this device\'s clock, then refines it with a measured round trip', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    const store = inGame()
    const getClock = vi.fn(async () => ({ outcome: 'CLOCK', serverTime: 2500 }) as const)
    createGameActions({ store, commands: stubCommands({ game: { getClock } }) }).keepInStep()

    startTimer(store)
    expect(store.state.game.localDeadline).toBe(4000)
    await settle()

    expect(getClock).toHaveBeenCalledTimes(1)
    expect(store.state.game.localDeadline).toBe(3500)
  })

  it('has no deadline once the timer stops', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    const store = inGame()
    createGameActions({ store, commands: stubCommands({ game: { getClock: vi.fn(() => new Promise<never>(() => undefined)) } }) }).keepInStep()
    startTimer(store)

    store.send({ type: 'program.timerChanged', payload: { gameId, timer: { status: 'CLOSED' }, serverTime: 3000 } })

    expect(store.state.game.localDeadline).toBeNull()
  })

  it('tries again twice when the clock cannot be read, then keeps the first estimate', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    const store = inGame()
    const getClock = vi.fn(() => Promise.reject(new Error('timeout')))
    createGameActions({ store, commands: stubCommands({ game: { getClock } }) }).keepInStep()

    startTimer(store)
    for (let attempt = 0; attempt < 5; attempt++) await settle()

    expect(getClock).toHaveBeenCalledTimes(3)
    expect(store.state.game.localDeadline).toBe(4000)
  })

  it('ignores a reading that arrives after the timer changed', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    const store = inGame()
    const getClock = vi.fn(async () => { await settle(); return { outcome: 'CLOCK', serverTime: 2500 } as const })
    createGameActions({ store, commands: stubCommands({ game: { getClock } }) }).keepInStep()

    startTimer(store)
    store.send({ type: 'program.timerChanged', payload: { gameId, timer: { status: 'CLOSED' }, serverTime: 3000 } })
    await settle()
    await settle()

    expect(store.state.game.localDeadline).toBeNull()
  })
})

describe('submitProgram', () => {
  it('sends the chosen cards and shows the program as accepted', async () => {
    const store = inGame()
    fillRegisters(store)
    const submit = vi.fn(accepted)

    createGameActions({ store, commands: stubCommands({ program: { submit } }) }).submitProgram()
    expect(store.state.game.submission).toBe('pending')
    await settle()

    expect(submit).toHaveBeenCalledWith({ cardIds: cards.slice(0, 5).map((card) => card.id) })
    expect(store.state.game.submission).toBe('accepted')
  })

  it('does not know whether the program arrived when there is no answer', async () => {
    const store = inGame()
    fillRegisters(store)
    const submit = vi.fn(() => Promise.reject(new Error('timeout')))

    createGameActions({ store, commands: stubCommands({ program: { submit } }) }).submitProgram()
    await settle()

    expect(store.state.game.submission).toBe('uncertain')
  })

  it('does not send an incomplete program', () => {
    const store = inGame()
    const submit = vi.fn()

    createGameActions({ store, commands: stubCommands({ program: { submit } }) }).submitProgram()

    expect(submit).not.toHaveBeenCalled()
  })

  it('drops an answer that arrives after the connection was lost', async () => {
    const store = inGame()
    fillRegisters(store)
    const submit = vi.fn(async () => { await settle(); return { outcome: 'ACCEPTED' } as const })

    createGameActions({ store, commands: stubCommands({ program: { submit } }) }).submitProgram()
    store.send({ type: 'disconnected' })
    await settle()
    await settle()

    expect(store.state.game.submission).not.toBe('accepted')
  })
})

describe('submitDecisions', () => {
  const deciding = () => inGame({ ...programming, decisionGroup })

  it('sends the answers', async () => {
    const store = deciding()
    const submitDecisions = vi.fn(accepted)

    createGameActions({ store, commands: stubCommands({ game: { submitDecisions } }) }).submitDecisions(decisions)
    expect(store.state.game.submittingDecisions).toBe(true)
    await settle()

    expect(submitDecisions).toHaveBeenCalledWith(decisions)
    expect(store.state.game.error).toBeNull()
  })

  it('tells the player when the answers are rejected', async () => {
    const store = deciding()
    const submitDecisions = vi.fn(async () => ({ outcome: 'INVALID_DECISIONS' }) as const)

    createGameActions({ store, commands: stubCommands({ game: { submitDecisions } }) }).submitDecisions(decisions)
    await settle()

    expect(store.state.game).toMatchObject({ submittingDecisions: false, error: expect.stringMatching(/rejected/) })
  })

  it('tells the player when there is no answer', async () => {
    const store = deciding()
    const submitDecisions = vi.fn(() => Promise.reject(new Error('timeout')))

    createGameActions({ store, commands: stubCommands({ game: { submitDecisions } }) }).submitDecisions(decisions)
    await settle()

    expect(store.state.game.error).toMatch(/No acknowledgement/)
  })

  it('ignores answers to a group that is not being decided', () => {
    const store = deciding()
    const submitDecisions = vi.fn()

    createGameActions({ store, commands: stubCommands({ game: { submitDecisions } }) })
      .submitDecisions({ ...decisions, groupId: 'other' })

    expect(submitDecisions).not.toHaveBeenCalled()
  })

  it('does not send answers twice', () => {
    const store = deciding()
    const submitDecisions = vi.fn(() => new Promise<never>(() => undefined))
    const actions = createGameActions({ store, commands: stubCommands({ game: { submitDecisions } }) })

    actions.submitDecisions(decisions)
    actions.submitDecisions(decisions)

    expect(submitDecisions).toHaveBeenCalledTimes(1)
  })
})

describe('upgrade commands', () => {
  it('reports a rejected purchase to the buyer', async () => {
    const store = inGame({ ...programming, state: { ...programming.state, phase: 'UPGRADE' } })
    const buy = vi.fn(async () => ({ outcome: 'NOT_YOUR_TURN' as const }))
    createGameActions({ store, commands: stubCommands({ upgrade: { buy } }) }).buyUpgrade('hover')
    await settle()

    expect(buy).toHaveBeenCalledWith('hover')
    expect(store.state.game.error).toBe('It is not your turn to buy.')
  })

  it('requests use of the selected card', async () => {
    const store = inGame()
    const use = vi.fn(accepted)
    createGameActions({ store, commands: stubCommands({ upgrade: { use } }) }).activateUpgrade('recharge')
    await settle()

    expect(use).toHaveBeenCalledWith('recharge')
    expect(store.state.game.error).toBeNull()
  })
})

describe('finishUpgrade', () => {
  const upgrading = () => inGame({ ...programming, state: { ...programming.state, phase: 'UPGRADE' } })

  it('tells the service the player is done', async () => {
    const store = upgrading()
    const done = vi.fn(accepted)

    createGameActions({ store, commands: stubCommands({ upgrade: { done } }) }).finishUpgrade()
    expect(store.state.game.upgradeRequest).not.toBe('idle')
    await settle()

    expect(done).toHaveBeenCalled()
  })

  it('does nothing outside the upgrade phase', () => {
    const store = inGame()
    const done = vi.fn()

    createGameActions({ store, commands: stubCommands({ upgrade: { done } }) }).finishUpgrade()

    expect(done).not.toHaveBeenCalled()
  })
})

describe('vote', () => {
  it('reports whether the vote was accepted', async () => {
    const store = inGame()
    const vote = vi.fn()
      .mockResolvedValueOnce({ outcome: 'ACCEPTED' })
      .mockResolvedValueOnce({ outcome: 'PROPOSAL_CLOSED' })
      .mockRejectedValueOnce(new Error('timeout'))
    const actions = createGameActions({ store, commands: stubCommands({ game: { vote } }) })

    expect(await actions.vote('proposal', true)).toBe(true)
    expect(await actions.vote('proposal', true)).toBe(false)
    expect(await actions.vote('proposal', true)).toBe(false)
    expect(vote).toHaveBeenCalledWith('proposal', true)
  })

  it('does not vote while disconnected', async () => {
    const store = inGame()
    store.send({ type: 'disconnected' })
    const vote = vi.fn()

    expect(await createGameActions({ store, commands: stubCommands({ game: { vote } }) }).vote('proposal', false)).toBe(false)
    expect(vote).not.toHaveBeenCalled()
  })
})
