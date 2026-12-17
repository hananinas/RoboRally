import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ColorOption, LobbySummary, MapSummary, ResumableGame, RobotDesign,
} from '@robo-rally/game-events'
import { api } from '../transport/http.ts'
import { REFERENCE_UNAVAILABLE, wasAborted, type Api } from '../application/api.ts'
import { createActions } from '../application/actions.ts'
import useGameConnection from '../ui/game/useGameConnection.ts'
import { createSessionStore } from '../application/session.ts'
import useSession from '../ui/shared/useSession.ts'
import useGameSocket from './useGameSocket.ts'
import { createCommands } from '../transport/commands.ts'
import { prefersReducedMotion, subscribeToConnection, subscribeToServerEvents } from '../transport/incoming.ts'

function useReferenceList<T>(
  load: (signal: AbortSignal) => Promise<readonly T[]>,
  neededBy: 'lobby' | 'board' | null, setFailed: (code: string) => void,
): readonly T[] {
  const [listed, setListed] = useState<readonly T[]>([])

  useEffect(() => {
    if (listed.length > 0) return
    const pending = new AbortController()
    void load(pending.signal)
      .then(setListed)
      .catch((error: unknown) => {
        if (wasAborted(pending.signal, error)) return
        console.error(error)
        setFailed(REFERENCE_UNAVAILABLE)
      })
    return () => pending.abort()
  }, [load, neededBy, listed.length, setFailed])

  return listed
}

export default function useMembershipConnection() {
  const connection = useGameSocket()
  const { socket } = connection
  const [store] = useState(createSessionStore)
  const commands = useMemo(() => createCommands(socket), [socket])
  const actions = useMemo(
    () => createActions({ store, commands }, { reducedMotion: prefersReducedMotion }),
    [store, commands],
  )
  const game = useGameConnection(store, actions.game)
  const { membership, connectedSeatsByGameId, busy } = useSession(store)
  const [lobbies, setLobbies] = useState<readonly LobbySummary[]>([])
  const [maps, setMaps] = useState<readonly MapSummary[]>([])
  const [mapsLoaded, setMapsLoaded] = useState(false)
  const [referenceError, setReferenceError] = useState<string | null>(null)
  const colors = useReferenceList<ColorOption>(
    api.colors, membership.status === 'in-lobby' ? 'lobby' : null, setReferenceError,
  )
  const robots = useReferenceList<RobotDesign>(
    api.robotDesigns,
    membership.status === 'in-lobby' ? 'lobby' : membership.status === 'in-game' ? 'board' : null,
    setReferenceError,
  )
  const [listError, setListError] = useState<string | null>(null)
  const [resumableGames, setResumableGames] = useState<readonly ResumableGame[] | null>(null)
  const [resumableFailed, setResumableFailed] = useState(false)
  const pendingResumable = useRef<AbortController | null>(null)

  const refreshResumableGames = useCallback(() => {
    pendingResumable.current?.abort()
    const pending = new AbortController()
    pendingResumable.current = pending
    void api.resumableGames(pending.signal)
      .then((fetched) => {
        setResumableFailed(false)
        setResumableGames(fetched)
      })
      .catch((error: unknown) => {
        if (wasAborted(pending.signal, error)) return
        console.error(error)
        setResumableFailed(true)
      })
  }, [])

  useEffect(() => {
    const stopServerEvents = subscribeToServerEvents(socket, store.send)
    const stopConnection = subscribeToConnection(socket, {
      connected: (recovered) => store.send({ type: 'connected', recovered }),
      disconnected: () => store.send({ type: 'disconnected' }),
      failed: (message) => {
        store.send({ type: 'connect-error', message })
        if (message === 'USER_ALREADY_IN_GAME' && store.state.game.assignment !== null) socket.disconnect()
      },
    })
    const stopListening = store.subscribe(({ event }) => {
      if (event.type === 'game.assemblyClosed') refreshResumableGames()
    })
    return () => {
      stopServerEvents()
      stopConnection()
      stopListening()
      // This socket is going away without necessarily saying so.
      if (store.state.connected) store.send({ type: 'disconnected' })
    }
  }, [socket, store, refreshResumableGames])

  useEffect(() => actions.watch(), [actions])

  const refreshLobbies = useCallback(() => {
    void actions.lobby.list().then((listing) => {
      if (listing === null) return
      if ('lobbies' in listing) {
        setListError(null)
        setLobbies(listing.lobbies)
      } else setListError(listing.error)
    })
  }, [actions])

  useEffect(() => {
    if (membership.status !== 'browsing') return
    refreshLobbies()
    refreshResumableGames()
    const pendingMaps = new AbortController()
    void api.maps(pendingMaps.signal)
      .then((fetched) => {
        setMaps(fetched)
        setMapsLoaded(true)
      })
      .catch((error: unknown) => {
        if (wasAborted(pendingMaps.signal, error)) return
        console.error(error)
        setReferenceError(REFERENCE_UNAVAILABLE)
        setMapsLoaded(true)
      })
    return () => pendingMaps.abort()
  }, [membership.status, refreshLobbies, refreshResumableGames])

  return {
    connection, game, membership, busy, lobbies, maps, mapsLoaded, colors, robots, listError, referenceError,
    connectedSeatsByGameId, resumableGames, resumableFailed, api: api satisfies Api,
    joinLobby: actions.lobby.join,
    createLobby: actions.lobby.create,
    selectRobot: actions.lobby.selectRobot,
    startLobby: actions.lobby.start,
    reopenGame: actions.assembly.reopen,
    startAssembly: actions.assembly.start,
    leaveMembership: actions.leave,
    refreshLobbies, refreshResumableGames,
    retrySync: () => store.state.connected ? store.send({ type: 'sync-requested' }) : connection.connect(),
  }
}
