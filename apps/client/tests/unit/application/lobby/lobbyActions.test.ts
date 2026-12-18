import { describe, expect, it, vi } from 'vitest'
import { createLobbyActions } from '../../../../src/application/lobby/lobbyActions.ts'
import { browsing, connectedStore, inLobby, lobby, settle, stubCommands, synced } from '../testSupport.ts'

describe('join', () => {
  it('shows the lobby it was let into', async () => {
    const store = browsing()
    const join = vi.fn(async () => ({ outcome: 'LOBBY_JOINED', lobby }) as const)

    await createLobbyActions({ store, commands: stubCommands({ lobby: { join } }) }).join('lobby-1')

    expect(join).toHaveBeenCalledWith('lobby-1')
    expect(store.state.membership.status).toBe('in-lobby')
  })

  it('shows why it was turned away', async () => {
    const store = browsing()
    const join = vi.fn(async () => ({ outcome: 'LOBBY_FULL' }) as const)

    await createLobbyActions({ store, commands: stubCommands({ lobby: { join } }) }).join('lobby-1')

    expect(store.state.membership).toMatchObject({ status: 'browsing', error: 'LOBBY_FULL' })
  })

  it('asks where the player is when the lobby does not answer', async () => {
    const store = browsing()
    const join = vi.fn(() => Promise.reject(new Error('timeout')))

    await createLobbyActions({ store, commands: stubCommands({ lobby: { join } }) }).join('lobby-1')

    expect(store.state.membership.status).toBe('resyncing')
  })

  it('does nothing while another command is in flight', async () => {
    const store = browsing()
    store.send({ type: 'command-started' })
    const join = vi.fn()

    await createLobbyActions({ store, commands: stubCommands({ lobby: { join } }) }).join('lobby-1')

    expect(join).not.toHaveBeenCalled()
    expect(store.state.membership.status).toBe('browsing')
  })
})

describe('create', () => {
  it('shows the lobby it made', async () => {
    const store = browsing()
    const create = vi.fn(async () => ({ outcome: 'LOBBY_JOINED', lobby }) as const)

    await createLobbyActions({ store, commands: stubCommands({ lobby: { create } }) }).create(lobby.mapId, 'Lobby One')

    expect(create).toHaveBeenCalledWith(lobby.mapId, 'Lobby One')
    expect(store.state.membership.status).toBe('in-lobby')
  })
})

describe('selectRobot', () => {
  const updated = { ...lobby, playerCount: 2 }

  it('takes the updated lobby and reports the robot as taken', async () => {
    const store = inLobby()
    const selectRobot = vi.fn(async () => ({ outcome: 'ROBOT_SELECTED', lobby: updated }) as const)

    const selected = await createLobbyActions({ store, commands: stubCommands({ lobby: { selectRobot } }) })
      .selectRobot('tank', '#4d8deb')

    expect(selected).toBe(true)
    expect(selectRobot).toHaveBeenCalledWith('tank', '#4d8deb')
    expect(store.state.membership).toMatchObject({ status: 'in-lobby', lobby: updated })
    expect(store.state.busy).toBe(false)
  })

  it('takes the updated lobby and reports a taken colour', async () => {
    const store = inLobby()
    const selectRobot = vi.fn(async () => ({ outcome: 'COLOUR_TAKEN', lobby: updated }) as const)

    const selected = await createLobbyActions({ store, commands: stubCommands({ lobby: { selectRobot } }) })
      .selectRobot('tank')

    expect(selected).toBe(false)
    expect(store.state.membership).toMatchObject({ lobby: updated, error: 'COLOUR_TAKEN' })
  })

  it('reports a taken colour that comes without a lobby', async () => {
    const store = inLobby()
    const selectRobot = vi.fn(async () => ({ outcome: 'COLOUR_TAKEN' }) as const)

    await createLobbyActions({ store, commands: stubCommands({ lobby: { selectRobot } }) }).selectRobot('tank')

    expect(store.state.membership).toMatchObject({ lobby, error: 'COLOUR_TAKEN' })
  })

  it('reports any other failure', async () => {
    const store = inLobby()
    const selectRobot = vi.fn(async () => ({ outcome: 'NOT_A_MEMBER' }) as const)

    const selected = await createLobbyActions({ store, commands: stubCommands({ lobby: { selectRobot } }) })
      .selectRobot('tank')

    expect(selected).toBe(false)
    expect(store.state.membership).toMatchObject({ error: 'NOT_A_MEMBER' })
  })

  it('reports a failed sync when there is no answer', async () => {
    const store = inLobby()
    const selectRobot = vi.fn(() => Promise.reject(new Error('timeout')))

    const selected = await createLobbyActions({ store, commands: stubCommands({ lobby: { selectRobot } }) })
      .selectRobot('tank')

    expect(selected).toBe(false)
    expect(store.state.membership.status).toBe('sync-failed')
    expect(store.state.busy).toBe(false)
  })

  it('does nothing outside a lobby', async () => {
    const store = browsing()
    const selectRobot = vi.fn()

    const selected = await createLobbyActions({ store, commands: stubCommands({ lobby: { selectRobot } }) })
      .selectRobot('tank')

    expect(selected).toBe(false)
    expect(selectRobot).not.toHaveBeenCalled()
  })

  it('drops the answer when the connection was lost meanwhile', async () => {
    const store = inLobby()
    const selectRobot = vi.fn(async () => {
      await settle()
      return { outcome: 'ROBOT_SELECTED', lobby: updated } as const
    })

    const selecting = createLobbyActions({ store, commands: stubCommands({ lobby: { selectRobot } }) })
      .selectRobot('tank')
    store.send({ type: 'disconnected' })

    expect(await selecting).toBe(false)
    expect(store.state.membership.status).toBe('resyncing')
  })
})

describe('start', () => {
  it('asks where the player is once the game has started', async () => {
    const store = inLobby()
    const start = vi.fn(async () => ({ outcome: 'STARTED', gameId: 'game' }) as const)

    await createLobbyActions({ store, commands: stubCommands({ lobby: { start } }) }).start()

    expect(store.state.membership.status).toBe('resyncing')
  })

  it('shows why the game could not start', async () => {
    const store = inLobby()
    const start = vi.fn(async () => ({ outcome: 'NOT_LOBBY_OWNER' }) as const)

    await createLobbyActions({ store, commands: stubCommands({ lobby: { start } }) }).start()

    expect(store.state.membership).toMatchObject({ status: 'in-lobby', error: 'NOT_LOBBY_OWNER' })
  })

  it('does nothing outside a lobby', async () => {
    const store = browsing()
    const start = vi.fn()

    await createLobbyActions({ store, commands: stubCommands({ lobby: { start } }) }).start()

    expect(start).not.toHaveBeenCalled()
  })
})

describe('list', () => {
  it('returns the lobbies found', async () => {
    const store = browsing()
    const list = vi.fn(async () => ({ outcome: 'LOBBIES_FOUND', lobbies: [lobby] }) as const)

    expect(await createLobbyActions({ store, commands: stubCommands({ lobby: { list } }) }).list())
      .toEqual({ lobbies: [lobby] })
  })

  it('returns why there are none', async () => {
    const store = browsing()
    const list = vi.fn(async () => ({ outcome: 'INTERNAL_ERROR' }) as const)

    expect(await createLobbyActions({ store, commands: stubCommands({ lobby: { list } }) }).list())
      .toEqual({ error: 'INTERNAL_ERROR' })
  })

  it('reports a timeout', async () => {
    const store = browsing()
    const list = vi.fn(() => Promise.reject(new Error('timeout')))

    expect(await createLobbyActions({ store, commands: stubCommands({ lobby: { list } }) }).list())
      .toEqual({ error: 'TIMEOUT' })
  })

  it('does not ask while disconnected', async () => {
    const store = browsing()
    store.send({ type: 'disconnected' })
    const list = vi.fn()

    expect(await createLobbyActions({ store, commands: stubCommands({ lobby: { list } }) }).list()).toBeNull()
    expect(list).not.toHaveBeenCalled()
  })

  it('drops an answer that a later request has replaced', async () => {
    const store = browsing()
    const list = vi.fn(async () => {
      await settle()
      return { outcome: 'LOBBIES_FOUND', lobbies: [] } as const
    })
    const actions = createLobbyActions({ store, commands: stubCommands({ lobby: { list } }) })

    const [first, second] = await Promise.all([actions.list(), actions.list()])

    expect(first).toBeNull()
    expect(second).toEqual({ lobbies: [] })
  })

  it('drops an answer that arrives after the player left the list', async () => {
    const store = connectedStore(synced)
    const list = vi.fn(async () => {
      await settle()
      return { outcome: 'LOBBIES_FOUND', lobbies: [] } as const
    })

    const listing = createLobbyActions({ store, commands: stubCommands({ lobby: { list } }) }).list()
    store.send({ type: 'lobby-requested', lobbyId: null })

    expect(await listing).toBeNull()
  })
})
