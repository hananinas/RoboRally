import { describe, expect, it, vi } from 'vitest'
import {
  createSessionStore, createSession, initializationOf, sessionReducer,
  type Change, type Session, type SessionEvent,
} from './session.ts'
import { assembly, gameId, initialization, lobby, user } from './testSupport.ts'

function run(events: readonly SessionEvent[], from: Session = createSession()): Session {
  return events.reduce(sessionReducer, from)
}

const synced: SessionEvent = { type: 'membership-result', result: { outcome: 'NO_MEMBERSHIP', user } }
const startedGame: SessionEvent = { type: 'game.started', payload: { initialization } }
const inLobby = run([synced, { type: 'lobby-requested', lobbyId: 'lobby-1' }, { type: 'lobby-result', result: { outcome: 'LOBBY_JOINED', lobby } }])
const inGame = run([startedGame], inLobby)

describe('session', () => {
  it('starts out resyncing, with no game and no epoch', () => {
    const session = createSession()

    expect(session.membership.status).toBe('resyncing')
    expect(session.game.assignment).toBeNull()
    expect(session.epoch).toBe(0)
  })

  it('puts the player into the game when the lobby starts it', () => {
    expect(inLobby.membership.status).toBe('in-lobby')
    expect(inGame.membership).toMatchObject({ status: 'in-game', gameId })
    expect(inGame.game).toMatchObject({ connected: true, assignment: initialization.assignment })
  })

  it('puts the player into the game they are found to be in on sync', () => {
    const session = run([{ type: 'membership-result', result: { outcome: 'IN_GAME', user, initialization } }])

    expect(session.membership.status).toBe('in-game')
    expect(session.game.assignment).toEqual(initialization.assignment)
  })

  it('does not restart the game it is already showing', () => {
    const before = run([{ type: 'program.timerChanged', payload: { gameId, timer: { status: 'IDLE' }, serverTime: 0 } }], inGame)

    expect(sessionReducer(before, startedGame).game).toBe(before.game)
  })

  it('hands game events to the game only while there is one', () => {
    const aborted: SessionEvent = { type: 'game.aborted', payload: { gameId } }

    expect(sessionReducer(inLobby, aborted)).toBe(inLobby)
    expect(sessionReducer(inGame, aborted).game.aborted).toBe(true)
  })

  const resyncing = sessionReducer(inGame, { type: 'sync-requested' })

  it.each<[string, Session, SessionEvent]>([
    ['leaves', inGame, { type: 'left' }],
    ['is adjourned', inGame, { type: 'game.adjourned', payload: { gameId } }],
    ['is found to have no membership', resyncing, synced],
  ])('forgets the game when the player %s', (_, from, event) => {
    const session = sessionReducer(from, event)

    expect(session.game.assignment).toBeNull()
    expect(session.membership.status).not.toBe('in-game')
  })

  it('keeps the game while it asks where the player is', () => {
    expect(resyncing.membership.status).toBe('resyncing')
    expect(resyncing.game).toBe(inGame.game)
  })

  it('counts how many seats are occupied in each assembly it hears about', () => {
    let session = sessionReducer(createSession(), { type: 'game.assemblyUpdated', payload: { assembly } })
    expect(session.connectedSeatsByGameId.get(gameId)).toBe(1)

    session = sessionReducer(session, { type: 'game.assemblyClosed', payload: { gameId } })
    expect(session.connectedSeatsByGameId.get(gameId)).toBe(0)
  })
})

describe('connection', () => {
  it('moves to the next epoch whenever the connection is lost', () => {
    const lost = sessionReducer(inGame, { type: 'disconnected' })

    expect(lost.epoch).toBe(inGame.epoch + 1)
    expect(lost.game.connected).toBe(false)
    expect(lost.membership.status).toBe('in-game')
  })

  it('keeps the game across a recovered connection', () => {
    const lost = sessionReducer(inGame, { type: 'disconnected' })
    const back = sessionReducer(lost, { type: 'connected', recovered: true })

    expect(back.membership).toBe(inGame.membership)
    expect(back.game.connected).toBe(true)
    expect(back.game.error).toBeNull()
  })

  it('asks where the player is again after a connection that was not recovered', () => {
    const lost = sessionReducer(inGame, { type: 'disconnected' })
    const back = sessionReducer(lost, { type: 'connected', recovered: false })

    expect(back.membership.status).toBe('resyncing')
    expect(back.game.connected).toBe(false)
  })

  it('does not trust a recovered connection when a register edit may have been lost', () => {
    const unsaved = run([{ type: 'registers-unsaved' }, { type: 'disconnected' }], inGame)
    const back = sessionReducer(unsaved, { type: 'connected', recovered: true })

    expect(back.membership.status).toBe('resyncing')
    expect(back.game.connected).toBe(false)
  })

  it('trusts a recovered connection once the edit was saved', () => {
    const saved = run([{ type: 'registers-unsaved' }, { type: 'registers-saved' }, { type: 'disconnected' }], inGame)

    expect(sessionReducer(saved, { type: 'connected', recovered: true }).membership.status).toBe('in-game')
  })

  it('shows the connect error only to a player who is in a game', () => {
    const refused: SessionEvent = { type: 'connect-error', message: 'USER_ALREADY_IN_GAME' }

    expect(sessionReducer(inLobby, refused)).toBe(inLobby)
    expect(sessionReducer(inGame, refused).game.error).not.toBeNull()
  })
})

describe('initializationOf', () => {
  it('finds the game in the events that put a player into one', () => {
    expect(initializationOf({ ...startedGame as Extract<SessionEvent, { type: 'game.started' }>, reducedMotion: true }))
      .toEqual({ initialization, reducedMotion: true })
    expect(initializationOf({ type: 'membership-result', result: { outcome: 'IN_GAME', user, initialization } }))
      .toEqual({ initialization, reducedMotion: undefined })
  })

  it('finds none in any other event', () => {
    expect(initializationOf(synced)).toBeNull()
    expect(initializationOf({ type: 'left' })).toBeNull()
  })
})

describe('membership', () => {
  it('tells listeners what changed, in order, even when a listener sends events of its own', () => {
    const membership = createSessionStore()
    const heard: string[] = []
    membership.subscribe(({ event }) => {
      heard.push(event.type)
      if (event.type === 'membership-result') membership.send({ type: 'disconnected' })
    })

    membership.send(synced)

    expect(heard).toEqual(['membership-result', 'disconnected'])
    expect(membership.epoch).toBe(1)
  })

  it('gives listeners the state before and after', () => {
    const membership = createSessionStore()
    const changes: Change[] = []
    membership.subscribe((change) => changes.push(change))

    membership.send(synced)

    expect(changes[0].previous.membership.status).toBe('resyncing')
    expect(changes[0].next).toBe(membership.state)
    expect(membership.state.membership.status).toBe('browsing')
  })

  it('stays quiet about events that change nothing', () => {
    const membership = createSessionStore()
    const listener = vi.fn()
    membership.send(synced)
    membership.subscribe(listener)

    membership.send({ type: 'game.aborted', payload: { gameId } })

    expect(listener).not.toHaveBeenCalled()
  })

  it('stops telling a listener that unsubscribed', () => {
    const membership = createSessionStore()
    const listener = vi.fn()
    const stop = membership.subscribe(listener)
    stop()

    membership.send(synced)

    expect(listener).not.toHaveBeenCalled()
  })
})

describe('connected and busy', () => {
  it('knows whether the connection is open', () => {
    const open = sessionReducer(createSession(), { type: 'connected', recovered: false })

    expect(createSession().connected).toBe(false)
    expect(open.connected).toBe(true)
    expect(sessionReducer(open, { type: 'disconnected' }).connected).toBe(false)
  })

  it('is busy from the start of a command to its end', () => {
    const started = sessionReducer(createSession(), { type: 'command-started' })

    expect(started.busy).toBe(true)
    expect(sessionReducer(started, { type: 'command-started' })).toBe(started)
    expect(sessionReducer(started, { type: 'command-finished' }).busy).toBe(false)
  })

  it('is no longer busy once the connection is lost, as the answer will never come', () => {
    const busy = sessionReducer(sessionReducer(createSession(), { type: 'connected', recovered: false }), { type: 'command-started' })

    expect(sessionReducer(busy, { type: 'disconnected' }).busy).toBe(false)
  })

  it('does not change when a command finishes that never started', () => {
    const session = createSession()

    expect(sessionReducer(session, { type: 'command-finished' })).toBe(session)
  })
})
