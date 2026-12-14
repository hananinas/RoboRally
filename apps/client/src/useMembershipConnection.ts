import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  ColorOption, LobbySummary, MapId, MapSummary, ResumableGame, RobotDesign, RobotDesignId, ServerToClientEvents,
} from '@robo-rally/game-events'
import { fetchJson, wasAborted, REFERENCE_UNAVAILABLE } from './api.ts'
import useGameConnection from './scenes/active-game/useGameConnection.ts'
import { createMembershipState, membershipReducer, type MembershipEvent } from './membershipState.ts'
import useGameSocket, { ACKNOWLEDGEMENT_TIMEOUT_MS } from './useGameSocket.ts'

const MEMBERSHIP_CONFLICT_RETRY_MS = 500
const MAX_MEMBERSHIP_CONFLICT_RETRIES = 10

function useReferenceList<T>(
  path: string, neededBy: 'lobby' | 'board' | null, setFailed: (code: string) => void,
): readonly T[] {
  const [listed, setListed] = useState<readonly T[]>([])

  useEffect(() => {
    if (listed.length > 0) return
    const pending = new AbortController()
    void fetchJson<readonly T[]>(path, { signal: pending.signal })
      .then(setListed)
      .catch((error: unknown) => {
        if (wasAborted(pending.signal, error)) return
        console.error(error)
        setFailed(REFERENCE_UNAVAILABLE)
      })
    return () => pending.abort()
  }, [path, neededBy, listed.length, setFailed])

  return listed
}

export default function useMembershipConnection() {
  const connection = useGameSocket()
  const { socket } = connection
  const game = useGameConnection(socket)
  const { initialize, dispatch: dispatchGame, needsReconciliation } = game
  const [membership, setMembership] = useState(createMembershipState)
  const current = useRef(membership)
  const generation = useRef(0)
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [lobbies, setLobbies] = useState<readonly LobbySummary[]>([])
  const [maps, setMaps] = useState<readonly MapSummary[]>([])
  const [mapsLoaded, setMapsLoaded] = useState(false)
  const [assembledByGameId, setAssembledByGameId] = useState<ReadonlyMap<string, number>>(new Map())
  const [referenceError, setReferenceError] = useState<string | null>(null)
  const colors = useReferenceList<ColorOption>(
    '/colors', membership.status === 'waiting' ? 'lobby' : null, setReferenceError,
  )
  const robots = useReferenceList<RobotDesign>(
    '/robot-designs',
    membership.status === 'waiting' ? 'lobby' : membership.status === 'joined' ? 'board' : null,
    setReferenceError,
  )
  const [listError, setListError] = useState<string | null>(null)
  const listAttempt = useRef(0)
  const [resumableGames, setResumableGames] = useState<readonly ResumableGame[] | null>(null)
  const [resumableFailed, setResumableFailed] = useState(false)
  const pendingResumable = useRef<AbortController | null>(null)

  const refreshResumableGames = useCallback(() => {
    pendingResumable.current?.abort()
    const pending = new AbortController()
    pendingResumable.current = pending
    void fetchJson<readonly ResumableGame[]>('/games/resumable', { signal: pending.signal })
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

  // Update event-time state before the next Socket.IO packet is handled.
  const dispatch = useCallback((event: MembershipEvent) => {
    const next = membershipReducer(current.current, event)
    if (event.type === 'game-started' && next !== current.current && next.status === 'joined') initialize(event.initialization)
    if (event.type === 'membership-result' && next.status === 'joined' && event.result.outcome === 'IN_GAME') initialize(event.result.initialization)
    if (event.type === 'left' || event.type === 'adjourned'
      || (event.type === 'membership-result' && event.result.outcome === 'NO_MEMBERSHIP')) dispatchGame({ type: 'reset' })
    current.current = next
    setMembership(next)
  }, [initialize, dispatchGame])

  const run = useCallback(async (operation: () => Promise<MembershipEvent | undefined>, kind: 'sync' | 'command' | 'start' = 'command') => {
    if (pending.current || !socket.connected) return
    pending.current = true
    setBusy(true)
    const attempt = generation.current
    try {
      const event = await operation()
      if (generation.current === attempt && socket.connected && event) dispatch(event)
    } catch {
      // A timed-out lobby command may have succeeded; query membership before choosing a screen.
      if (generation.current === attempt && socket.connected && !(kind === 'start' && current.current.status === 'joined')) {
        dispatch(kind === 'sync' ? { type: 'error', error: 'TIMEOUT' } : { type: 'sync-requested' })
      }
    } finally {
      if (generation.current === attempt) {
        pending.current = false
        setBusy(false)
      }
    }
  }, [socket, dispatch])

  useEffect(() => {
    const disconnected = () => {
      generation.current += 1
      listAttempt.current += 1
      pending.current = false
      setBusy(false)
      dispatch({ type: 'disconnected' })
    }
    const connected = () => {
      if (!(current.current.status === 'joined' && socket.recovered && !needsReconciliation())) dispatch({ type: 'sync-requested' })
    }
    const started: ServerToClientEvents['game.started'] = (payload) => {
      if (socket.connected) dispatch({ type: 'game-started', ...payload })
    }
    const updated: ServerToClientEvents['lobby.updated'] = ({ lobby }) => {
      if (socket.connected) dispatch({ type: 'lobby-updated', lobby })
    }
    const assemblyUpdated: ServerToClientEvents['game.assemblyUpdated'] = ({ assembly }) => {
      if (socket.connected) dispatch({ type: 'assembly-updated', assembly })
      const connected = assembly.seats.filter((seat) => seat.presence === 'CONNECTED').length
      setAssembledByGameId((known) => new Map(known).set(assembly.gameId, connected))
    }
    const assemblyClosed: ServerToClientEvents['game.assemblyClosed'] = ({ gameId }) => {
      setAssembledByGameId((known) => new Map(known).set(gameId, 0))
      refreshResumableGames()
    }
    const adjourned: ServerToClientEvents['game.adjourned'] = () => {
      if (socket.connected) dispatch({ type: 'adjourned' })
    }
    socket.on('disconnect', disconnected)
    socket.on('connect', connected)
    socket.on('game.started', started)
    socket.on('lobby.updated', updated)
    socket.on('game.assemblyUpdated', assemblyUpdated)
    socket.on('game.assemblyClosed', assemblyClosed)
    socket.on('game.adjourned', adjourned)
    return () => {
      socket.off('disconnect', disconnected)
      socket.off('connect', connected)
      socket.off('game.started', started)
      socket.off('lobby.updated', updated)
      socket.off('game.assemblyUpdated', assemblyUpdated)
      socket.off('game.assemblyClosed', assemblyClosed)
      socket.off('game.adjourned', adjourned)
      generation.current += 1
    }
  }, [socket, dispatch, needsReconciliation, refreshResumableGames])

  useEffect(() => {
    if (membership.status !== 'resyncing' || !socket.connected || busy) return
    void run(async () => {
      const attempt = generation.current
      const getMembership = () => socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emitWithAck('membership.get', {})
      let result = await getMembership()
      for (let retry = 0; retry < MAX_MEMBERSHIP_CONFLICT_RETRIES && result.outcome === 'ALREADY_HAS_MEMBERSHIP'; retry++) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, MEMBERSHIP_CONFLICT_RETRY_MS))
        if (generation.current !== attempt || !socket.connected) return
        result = await getMembership()
      }
      return { type: 'membership-result', result }
    }, 'sync')
  }, [membership, socket, connection.status, busy, run])

  const refreshLobbies = useCallback(() => {
    if (!socket.connected) return
    const attempt = ++listAttempt.current
    socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emit('lobby.list', {}, (error, result) => {
      if (attempt !== listAttempt.current || !socket.connected || current.current.status !== 'browsing') return
      if (error) setListError('TIMEOUT')
      else if (result.outcome === 'LOBBIES_FOUND') {
        setListError(null)
        setLobbies(result.lobbies)
      }
      else setListError(result.outcome)
    })
  }, [socket])

  useEffect(() => {
    if (membership.status !== 'browsing') return
    refreshLobbies()
    refreshResumableGames()
    const pendingMaps = new AbortController()
    void fetchJson<readonly MapSummary[]>('/maps', { signal: pendingMaps.signal })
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

  function joinLobby(lobbyId: string) {
    if (pending.current || !socket.connected) return
    dispatch({ type: 'lobby-requested', lobbyId })
    void run(async () => ({ type: 'lobby-result', result: await socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emitWithAck('lobby.join', { lobbyId }) }))
  }
  function createLobby(mapId: MapId, name: string) {
    if (pending.current || !socket.connected) return
    dispatch({ type: 'lobby-requested', lobbyId: null })
    void run(async () => ({
      type: 'lobby-result',
      result: await socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emitWithAck('lobby.create', { mapId, name }),
    }))
  }
  async function selectRobot(robotDesignId: RobotDesignId, colorHex?: string): Promise<boolean> {
    if (pending.current || !socket.connected) return false
    if (current.current.status !== 'waiting') return false
    pending.current = true
    setBusy(true)
    const attempt = generation.current
    try {
      const result = await socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS)
        .emitWithAck('lobby.selectRobot', { robotDesignId, ...(colorHex !== undefined ? { colorHex } : {}) })
      if (generation.current !== attempt || !socket.connected) return false
      if (result.outcome === 'ROBOT_SELECTED') {
        dispatch({ type: 'lobby-updated', lobby: result.lobby })
        return true
      }
      if (result.outcome === 'COLOUR_TAKEN') {
        dispatch({ type: 'lobby-updated', lobby: result.lobby })
        dispatch({ type: 'error', error: 'COLOUR_TAKEN' })
        return false
      }
      dispatch({ type: 'error', error: result.outcome })
      return false
    } catch {
      if (generation.current === attempt && socket.connected) {
        dispatch({ type: 'sync-requested' })
        dispatch({ type: 'error', error: 'TIMEOUT' })
      }
      return false
    } finally {
      if (generation.current === attempt) {
        pending.current = false
        setBusy(false)
      }
    }
  }
  function startLobby() {
    if (membership.status !== 'waiting') return
    void run(async () => {
      const result = await socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emitWithAck('lobby.start', {})
      if (result.outcome === 'STARTED' && current.current.status === 'joined') return
      return result.outcome === 'STARTED' || result.outcome === 'NOT_A_MEMBER'
        ? { type: 'sync-requested' } : { type: 'error', error: result.outcome }
    }, 'start')
  }
  function reopenGame(gameId: string) {
    if (pending.current || !socket.connected) return
    void run(async () => ({
      type: 'reopen-result',
      result: await socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emitWithAck('game.reopen', { gameId }),
    }))
  }
  function startAssembly() {
    if (membership.status !== 'assembling') return
    void run(async () => {
      const result = await socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emitWithAck('game.start', {})
      if (result.outcome === 'STARTED' && current.current.status === 'joined') return
      return result.outcome === 'STARTED' || result.outcome === 'NOT_A_MEMBER'
        ? { type: 'sync-requested' } : { type: 'error', error: result.outcome }
    }, 'start')
  }
  function leaveMembership() {
    void run(async () => {
      const result = membership.status === 'waiting'
        ? await socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emitWithAck('lobby.leave', {})
        : membership.status === 'assembling'
          ? await socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emitWithAck('game.detach', {})
          : game.state.assignment
            ? await socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS).emitWithAck('game.leave', {}) : undefined
      return result?.outcome === 'LEFT' || result?.outcome === 'DETACHED' || result?.outcome === 'GAME_NOT_FOUND'
        ? { type: 'left' } : { type: 'sync-requested' }
    })
  }

  return {
    connection, game, membership, busy, lobbies, maps, mapsLoaded, colors, robots, listError, referenceError,
    assembledByGameId, resumableGames, resumableFailed,
    joinLobby, startLobby, leaveMembership, refreshLobbies, refreshResumableGames,
    createLobby,
    selectRobot,
    reopenGame,
    startAssembly,
    retrySync: () => socket.connected ? dispatch({ type: 'sync-requested' }) : connection.connect(),
  }
}
