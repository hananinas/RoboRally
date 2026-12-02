import { err, ok, type Result } from 'neverthrow'
<<<<<<< HEAD
import { Lobby } from '@/domain/lobby/Lobby'
import { withValidatedRequest } from '@/socket/utilities/withValidatedRequest'
import { isBoardMapName } from '@/domain/game/boardMaps'
import { createGame } from '@/domain/game/GameFactory'
import {
  emptyRequestSchema, lobbyRequestSchema, createLobbyRequestSchema, robotSelectionRequestSchema, COLOR_PALETTE,
  type EmptyRequest, type LobbyRequest, type CreateLobbyRequest, type RobotSelectionRequest,
  type LobbyListResult, type LobbyJoinResult, type LobbyLeaveResult, type LobbyStartResult, type RobotSelectionResult,
=======
import { randomUUID } from 'node:crypto'
import type { Player } from '@/game/Player'
import type { Lobby, SessionContext } from '@/socket/sessionContext'
import { withSessionRequest } from '@/socket/utilities/withSessionRequest'
import { ROBOT_COLOURS } from '@/game/Robot'
import { boardMaps, type BoardMapName } from '@/game/boardMaps'
import { DEFAULT_ROBOT_ID, robotCatalog } from '@/game/robotCatalog'
import { createGame } from '@/game/GameFactory'
import {
  emptyRequestSchema, lobbyRequestSchema, createLobbyRequestSchema,
  robotSelectionRequestSchema,
  type RobotSpriteId,
  type EmptyRequest, type LobbyRequest, type RobotSelectionRequest, type RobotSelectionResult, type CreateLobbyRequest, type GameInitialization, type LobbyState, type User,
  type LobbyListResult, type LobbyJoinResult, type LobbyLeaveResult, type LobbyStartResult,
>>>>>>> origin/lobby_official
} from '@robo-rally/game-events'
import { robotCatalog } from '@/domain/game/robotCatalog'
import { GameSession } from '@/socket/gameSession/GameSession'
import type { GameSocket, GameSocketServer, SocketContext } from '@/socket/gameServer'
import { LobbySession, type ConnectedLobbyMember } from '@/socket/LobbySession'
import { presentInitialization } from '@/socket/presenters/gamePresenter'
import { presentBoardMaps, presentLobby, presentLobbySummary } from '@/socket/presenters/lobbyPresenter'

<<<<<<< HEAD
export function leaveLobby(context: SocketContext, socket: GameSocket): Result<void, 'NO_MEMBERSHIP' | 'NOT_A_MEMBER'> {
=======
const MAX_PLAYERS = 6
const lobbyRoom = (id: string) => `lobby:${id}`
export function presentLobby(lobby: Lobby): LobbyState {
  const map = boardMaps[lobby.mapName]
  return { lobbyId: lobby.lobbyId, name: lobby.name, mapName: lobby.mapName, mapDisplayName: map.name, mapIcon: map.icon,
    ownerUserId: lobby.members.keys().next().value!,
    playerCount: lobby.members.size, maxPlayers: MAX_PLAYERS,
    players: [...lobby.members.values()].map(({ user, robotSpriteId, colour }) => ({
      userId: user.userId, username: user.username, robotSpriteId, ...(colour ? { colour } : {}),
    })),
    robots: robotCatalog }
}

function isBoardMapName(mapName: string): mapName is BoardMapName {
  return Object.hasOwn(boardMaps, mapName)
}

function presentBoardMaps() {
  return Object.entries(boardMaps).map(([mapName, map]) => ({
    mapName,
    name: map.name,
    icon: map.icon,
    defaultForLobbyCreation: map.defaultForLobbyCreation,
  }))
}

function defaultLobbyMapName(): BoardMapName {
  const mapName = (Object.keys(boardMaps) as BoardMapName[])
    .find((name) => boardMaps[name].defaultForLobbyCreation)
  if (!mapName) throw new Error('No default map is configured for lobby creation')
  return mapName
}

export function leaveLobby(context: SessionContext, socket: GameSocket): void {
>>>>>>> origin/lobby_official
  const userId = socket.data.user.userId
  if (!context.registry.getActiveMembership(userId)) return err('NO_MEMBERSHIP')
  const lobbySession = context.registry.getCurrentLobby(userId)
  if (!lobbySession) return err('NOT_A_MEMBER')
  return lobbySession.isMember(socket).map(() => {
    lobbySession.leave(socket)
    context.registry.clearActiveMembership(userId)
    if (lobbySession.lobby.size === 0) context.registry.removeLobby(lobbySession.lobby.lobbyId)
  })
}

export function handleListLobbies(
  context: SocketContext,
  socket: GameSocket,
  payload: EmptyRequest,
  acknowledge: (result: LobbyListResult) => void,
): void {
<<<<<<< HEAD
  withValidatedRequest({
    socket, command: 'lobby.list', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => ok(user),
    run: (_user, ack) => {
      ack({
        outcome: 'LOBBIES_FOUND',
        maps: presentBoardMaps(),
        robots: robotCatalog,
        colorPalette: [...COLOR_PALETTE],
        lobbies: context.registry.lobbies.map((lobbySession) => presentLobbySummary(lobbySession.lobby)),
      })
    },
=======
  withSessionRequest(socket, 'lobby.list', emptyRequestSchema, payload, acknowledge, (_user, ack) => {
    ack({
      outcome: 'LOBBIES_FOUND',
      maps: presentBoardMaps(),
      robots: robotCatalog,
      lobbies: [...context.lobbies.values()].map((lobby) => {
        const { lobbyId, name, mapName, mapDisplayName, mapIcon, playerCount, maxPlayers } = presentLobby(lobby)
        return { lobbyId, name, mapName, mapDisplayName, mapIcon, playerCount, maxPlayers }
      }),
    })
>>>>>>> origin/lobby_official
  })
}

export function handleCreateLobby(
  context: SocketContext,
  socket: GameSocket,
  payload: CreateLobbyRequest,
  acknowledge: (result: LobbyJoinResult) => void,
): void {
<<<<<<< HEAD
  withValidatedRequest({
    socket, command: 'lobby.create', schema: createLobbyRequestSchema, payload, acknowledge,
    resolve: (user, data) => isBoardMapName(data.mapName)
      ? ok({ user, mapName: data.mapName, name: data.name })
      : err({ outcome: 'INVALID_REQUEST' as const }),
    run: ({ user, mapName, name }, ack) => {
      const membership = context.registry.getActiveMembership(user.userId)
      if (membership) {
        const existingLobbySession = context.registry.getCurrentLobby(user.userId)
        return ack(existingLobbySession && existingLobbySession.isMember(socket).isOk()
          ? { outcome: 'LOBBY_JOINED', lobby: presentLobby(existingLobbySession.lobby) }
          : { outcome: 'ALREADY_HAS_MEMBERSHIP' })
      }
      const lobby = new Lobby(name, mapName, user, socket.id, COLOR_PALETTE)
      void socket.join(LobbySession.roomFor(lobby.lobbyId))
      context.registry.addLobby(lobby)
      context.registry.setActiveMembership(user.userId, { kind: 'lobby', lobbyId: lobby.lobbyId })
      ack({ outcome: 'LOBBY_JOINED', lobby: presentLobby(lobby) })
    },
=======
  withSessionRequest(socket, 'lobby.create', createLobbyRequestSchema, payload, acknowledge, (user, ack) => {
    const mapName = payload.mapName ?? defaultLobbyMapName()
    if (!isBoardMapName(mapName)) return ack({ outcome: 'INVALID_REQUEST' })
    const session = context.sessionsByUser.get(user.userId)
    if (session) {
      const existing = session.kind === 'lobby' ? context.lobbies.get(session.lobbyId) : undefined
      return ack(existing?.members.get(user.userId)?.connectionId === socket.id
        ? { outcome: 'LOBBY_JOINED', lobby: presentLobby(existing) }
        : { outcome: 'USER_ALREADY_IN_SESSION' })
    }
    const lobbyId = randomUUID()
    const lobby: Lobby = { lobbyId, name: payload.name ?? `Lobby ${lobbyId.slice(0, 8)}`, mapName,
      members: new Map([[user.userId, {
        user, connectionId: socket.id, robotSpriteId: DEFAULT_ROBOT_ID,
      }]]) }
    void socket.join(lobbyRoom(lobbyId))
    context.lobbies.set(lobbyId, lobby)
    context.sessionsByUser.set(user.userId, { kind: 'lobby', lobbyId })
    ack({ outcome: 'LOBBY_JOINED', lobby: presentLobby(lobby) })
>>>>>>> origin/lobby_official
  })
}

export function handleJoinLobby(
  context: SocketContext,
  socket: GameSocket,
  payload: LobbyRequest,
  acknowledge: (result: LobbyJoinResult) => void,
): void {
<<<<<<< HEAD
  withValidatedRequest({
    socket, command: 'lobby.join', schema: lobbyRequestSchema, payload, acknowledge,
    resolve: (user, data) => {
      const lobbySession = context.registry.getLobby(data.lobbyId)
      return lobbySession ? ok({ user, lobbySession }) : err({ outcome: 'LOBBY_NOT_FOUND' as const })
    },
    run: ({ user, lobbySession }, ack) => {
      const membership = context.registry.getActiveMembership(user.userId)
      if (membership) {
        return ack(membership.kind === 'lobby' && membership.lobbyId === lobbySession.lobby.lobbyId
          && lobbySession.isMember(socket).isOk()
          ? { outcome: 'LOBBY_JOINED', lobby: presentLobby(lobbySession.lobby) }
          : { outcome: 'ALREADY_HAS_MEMBERSHIP' })
      }
      if (lobbySession.lobby.isFull) return ack({ outcome: 'LOBBY_FULL' })
      lobbySession.join(socket, COLOR_PALETTE)
      context.registry.setActiveMembership(user.userId, { kind: 'lobby', lobbyId: lobbySession.lobby.lobbyId })
      ack({ outcome: 'LOBBY_JOINED', lobby: presentLobby(lobbySession.lobby) })
    },
  })
}

export function handleSelectRobot(
  context: SocketContext,
  socket: GameSocket,
  payload: RobotSelectionRequest,
  acknowledge: (result: RobotSelectionResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'lobby.selectRobot', schema: robotSelectionRequestSchema, payload, acknowledge,
    resolve: (user, data) => {
      if (!robotCatalog.some((robot) => robot.id === data.robotSpriteId)) {
        return err({ outcome: 'INVALID_REQUEST' as const })
      }
      const lobbySession = context.registry.getCurrentLobby(user.userId)
      if (!lobbySession || lobbySession.isMember(socket).isErr()) return err({ outcome: 'NOT_A_MEMBER' as const })
      return ok({ user, lobbySession, robotSpriteId: data.robotSpriteId, colorHex: data.colorHex })
    },
    run: ({ user, lobbySession, robotSpriteId, colorHex }, ack) => {
      lobbySession.lobby.selectRobot(user.userId, robotSpriteId)
      
      if (colorHex !== undefined) {
        const selectColorResult = lobbySession.lobby.selectColor(user.userId, colorHex, COLOR_PALETTE)
        if (selectColorResult === 'TAKEN') {
          const lobby = presentLobby(lobbySession.lobby)
          return ack({ outcome: 'COLOUR_TAKEN', lobby })
        }
      }
      
      const lobby = presentLobby(lobbySession.lobby)
      ack({ outcome: 'ROBOT_SELECTED', lobby })
      socket.to(lobbySession.room).emit('lobby.updated', { lobby })
    },
=======
  withSessionRequest(socket, 'lobby.join', lobbyRequestSchema, payload, acknowledge, (user, ack) => {
    const lobby = context.lobbies.get(payload.lobbyId)
    if (!lobby) return ack({ outcome: 'LOBBY_NOT_FOUND' })
    const session = context.sessionsByUser.get(user.userId)
    if (session) {
      return ack(session.kind === 'lobby' && session.lobbyId === lobby.lobbyId
        && lobby.members.get(user.userId)?.connectionId === socket.id
        ? { outcome: 'LOBBY_JOINED', lobby: presentLobby(lobby) }
        : { outcome: 'USER_ALREADY_IN_SESSION' })
    }
    if (lobby.members.size >= MAX_PLAYERS) return ack({ outcome: 'LOBBY_FULL' })
    void socket.join(lobbyRoom(lobby.lobbyId))
    lobby.members.set(user.userId, { user, connectionId: socket.id, robotSpriteId: DEFAULT_ROBOT_ID })
    context.sessionsByUser.set(user.userId, { kind: 'lobby', lobbyId: lobby.lobbyId })
    ack({ outcome: 'LOBBY_JOINED', lobby: presentLobby(lobby) })
    socket.to(lobbyRoom(lobby.lobbyId)).emit('lobby.updated', { lobby: presentLobby(lobby) })
>>>>>>> origin/lobby_official
  })
}

export function handleSelectRobot(
  context: SessionContext,
  socket: GameSocket,
  payload: RobotSelectionRequest,
  acknowledge: (result: RobotSelectionResult) => void,
): void {
  withSessionRequest(socket, 'lobby.selectRobot', robotSelectionRequestSchema, payload, acknowledge, (user, ack) => {
    const knownRobot = robotCatalog.some((robot) => robot.id === payload.robotSpriteId)
    if (!knownRobot) return ack({ outcome: 'INVALID_REQUEST' })
    const session = context.sessionsByUser.get(user.userId)
    const lobby = session?.kind === 'lobby' ? context.lobbies.get(session.lobbyId) : undefined
    const member = lobby?.members.get(user.userId)
    if (!lobby || member?.connectionId !== socket.id) return ack({ outcome: 'NOT_LOBBY_MEMBER' })
    
    if (payload.colour) {
      const colourTaken = [...lobby.members.entries()].some(([userId, m]) => userId !== user.userId && m.colour === payload.colour)
      if (colourTaken) return ack({ outcome: 'INVALID_REQUEST' })
      member.colour = payload.colour
    }
    
    member.robotSpriteId = payload.robotSpriteId
    const state = presentLobby(lobby)
    ack({ outcome: 'ROBOT_SELECTED', lobby: state })
    socket.to(lobbyRoom(lobby.lobbyId)).emit('lobby.updated', { lobby: state })
  })
}

export function handleLeaveLobby(
  context: SocketContext,
  socket: GameSocket,
  payload: EmptyRequest,
  acknowledge: (result: LobbyLeaveResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'lobby.leave', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => ok(user),
    run: (_user, ack) => {
      const result = leaveLobby(context, socket)
      ack(result.isOk() || result.error === 'NO_MEMBERSHIP' ? { outcome: 'LEFT' } : { outcome: 'NOT_A_MEMBER' })
    },
  })
}

<<<<<<< HEAD
function startGame(io: GameSocketServer, lobby: Lobby, connectedMembers: ConnectedLobbyMember[]) {
  const gameSession = new GameSession(io, createGame(lobby.mapName, lobby.name))
  for (const { user, connectionId, robotSpriteId, colorHex } of connectedMembers) {
    const result = gameSession.addSeat(user, connectionId, robotSpriteId, colorHex)
    if (result.isErr()) throw new Error(result.error)
=======
type ConnectedLobbyMember = {
  user: User
  connectionId: string
  robotSpriteId: RobotSpriteId
  socket: GameSocket
}

function getConnectedMembers(context: SessionContext, lobby: Lobby): Result<ConnectedLobbyMember[], 'LOBBY_MEMBER_DISCONNECTED'> {
  const members: ConnectedLobbyMember[] = []
  for (const member of lobby.members.values()) {
    const socket = context.io.sockets.sockets.get(member.connectionId)
    if (!socket?.connected) return err('LOBBY_MEMBER_DISCONNECTED')
    members.push({ ...member, socket })
>>>>>>> origin/lobby_official
  }
  const state = gameSession.publicState()
  const seatedMembers = connectedMembers.map(({ user, socket }) => {
    const { player } = gameSession.getSeat(user.userId)!
    return { user, player, socket, initialization: presentInitialization(gameSession.game, player, state) }
  })
  for (const seatedMember of seatedMembers) {
    for (const room of [gameSession.publicRoom, gameSession.playerRoom(seatedMember.player.id)]) {
      void seatedMember.socket.join(room)
    }
  }
  return { gameSession, seatedMembers }
}

export function handleStartLobby(
  context: SocketContext,
  socket: GameSocket,
  payload: EmptyRequest,
  acknowledge: (result: LobbyStartResult) => void,
): void {
  const { io } = context
<<<<<<< HEAD
  withValidatedRequest({
    socket, command: 'lobby.start', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => {
      const lobbySession = context.registry.getCurrentLobby(user.userId)
      if (!lobbySession || lobbySession.isMember(socket).isErr()) return err({ outcome: 'NOT_A_MEMBER' as const })
      if (lobbySession.lobby.ownerUserId !== user.userId) return err({ outcome: 'NOT_LOBBY_OWNER' as const })
      const connectedResult = lobbySession.resolveConnectedMembers(context.io)
      if (connectedResult.isErr()) return err({ outcome: connectedResult.error })
      return ok({ lobbySession, connectedMembers: connectedResult.value })
    },
    run: ({ lobbySession, connectedMembers }, ack) => {
      const { lobby } = lobbySession
      const { gameSession, seatedMembers } = startGame(io, lobby, connectedMembers)
      for (const seatedMember of seatedMembers) lobbySession.disconnect(seatedMember.socket)
      context.registry.promoteLobbyToGame(lobbySession, gameSession, seatedMembers.map((seatedMember) => seatedMember.user.userId))
      for (const seatedMember of seatedMembers) {
        io.to(gameSession.playerRoom(seatedMember.player.id)).emit('game.started', {
          lobbyId: lobby.lobbyId, initialization: seatedMember.initialization,
        })
=======
  withSessionRequest(socket, 'lobby.start', emptyRequestSchema, payload, acknowledge, (user, ack) => {
    const session = context.sessionsByUser.get(user.userId)
    const lobby = session?.kind === 'lobby' ? context.lobbies.get(session.lobbyId) : undefined
    if (!lobby || lobby.members.get(user.userId)?.connectionId !== socket.id) return ack({ outcome: 'NOT_LOBBY_MEMBER' })
    if (lobby.members.keys().next().value !== user.userId) return ack({ outcome: 'NOT_LOBBY_OWNER' })

    const connected = getConnectedMembers(context, lobby)
    if (connected.isErr()) return ack({ outcome: connected.error })

    // The in-memory adapter joins synchronously. Prepare everything before publishing
    // or notifying clients; no event-loop yield can change the roster mid-transition.
    let gameContext: MembershipContext | undefined
    let prepared: { member: { user: User; player: Player }; socket: GameSocket; initialization: GameInitialization }[] = []
    try {
      const preparedContext = createGameContext(io, createGame(lobby.mapName, lobby.name))
      gameContext = preparedContext
      const members = connected.value.map(({ socket: connection, ...member }) => {
        const result = preparedContext.game.addPlayer(ROBOT_COLOURS[preparedContext.memberships.size], member.robotSpriteId)
        if (result.isErr()) throw new Error(result.error)
        const membership = { ...member, player: result.value }
        preparedContext.memberships.set(member.user.userId, membership)
        return { member: membership, socket: connection }
      })
      const state = preparedContext.publicState()
      prepared = members.map((entry) => ({
        ...entry, initialization: presentInitialization(preparedContext, entry.member, state),
      }))
      for (const entry of prepared) {
        for (const room of [gameContext.publicRoom, gameContext.playerRoom(entry.member.player.id)]) {
          void entry.socket.join(room)
        }
>>>>>>> origin/lobby_official
      }
      ack({ outcome: 'STARTED', gameId: gameSession.game.id })
    },
  })
}
