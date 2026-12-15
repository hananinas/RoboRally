import { err, ok, type Result } from 'neverthrow'
import type { RobotDesignId, SeatPresence, User } from '@robo-rally/game-events'
import { Lobby, type LobbyMember } from '@/domain/lobby/Lobby'
import { requireSocket } from '@/transport/socketio/connection/socketConnection'
import type { GameSocketServer } from '@/transport/socketio/gameServer'
import type { CatalogMap } from '@/maps/MapCatalog'
import { presentLobby } from '@/transport/socketio/presenters/lobbyPresenter'
import { lobbyRoom } from '@/transport/socketio/rooms'
import { Seats, type SessionHandlers } from '@/transport/socketio/seats'

/** A roster entry resolved to an open connection, for seating the lobby into a game. */
export type ConnectedLobbyMember = LobbyMember & { connectionId: string }

const LOBBY_RECONNECT_GRACE_MS = 10_000

export class LobbySession {
  readonly io: GameSocketServer
  readonly lobby: Lobby
  readonly map: CatalogMap
  readonly room: string
  private readonly seats: Seats<{ user: User }>
  private handlers: SessionHandlers = {}

  constructor(io: GameSocketServer, lobby: Lobby, map: CatalogMap) {
    this.io = io
    this.lobby = lobby
    this.map = map
    this.room = lobbyRoom(lobby.lobbyId)
    this.seats = new Seats<{ user: User }>({
      graceMs: LOBBY_RECONNECT_GRACE_MS,
      onPresenceChanged: (userId, presence) => this.notePresence(userId, presence),
    })
  }

  setHandlers(handlers: SessionHandlers): void {
    this.handlers = handlers
  }

  get lobbyId(): string {
    return this.lobby.lobbyId
  }

  isOwner(userId: string): boolean {
    return this.lobby.ownerUserId === userId
  }

  requireActiveSeat(userId: string, connectionId: string): Result<void, 'NOT_A_MEMBER'> {
    return this.seats.requireActiveSeat(userId, connectionId).map(() => undefined)
  }

  /** Whether this member has a connection bound to their seat, rather than one being held for them. */
  isConnected(userId: string): boolean {
    return this.seats.presenceOf(userId) === 'CONNECTED'
  }

  selectRobot(
    userId: string,
    connectionId: string,
    robotDesignId: RobotDesignId,
    colorHex: string | undefined,
  ): Result<() => void, 'NOT_OFFERED' | 'TAKEN'> {
    if (this.lobby.selectRobot(userId, robotDesignId) === 'NOT_OFFERED') return err('NOT_OFFERED')
    if (colorHex !== undefined && this.lobby.selectColor(userId, colorHex) === 'TAKEN') return err('TAKEN')
    return ok(() => this.announceLobby(connectionId))
  }

  /** Seats the member against this connection. */
  attach(user: User, connectionId: string): boolean {
    if (!this.lobby.getMember(user.userId)) return false
    this.seats.add({ user, connectionId })
    return true
  }

  join(user: User, connectionId: string): Result<void, 'FULL'> {
    return this.lobby.addMember(user).map(() => {
      this.attach(user, connectionId)
    })
  }

  markDisconnected(userId: string, connectionId: string): void {
    if (this.requireActiveSeat(userId, connectionId).isErr()) return
    this.seats.connectionLost(userId)
  }

  reattach(userId: string, connectionId: string): Result<void, 'ALREADY_HAS_MEMBERSHIP' | 'INTERNAL_ERROR'> {
    return this.seats.bind(userId, connectionId).map(() => undefined)
  }

  /** Gives a seat up by user id, so a member can be dropped without a socket of their own. */
  releaseSeat(userId: string): void {
    this.seats.remove(userId)
    this.lobby.removeMember(userId)
    this.handlers.onSeatReleased?.(userId)
    if (this.lobby.size === 0) this.handlers.onUnattended?.()
    else this.announceLobby()
  }

  resolveConnectedMembers(): Result<ConnectedLobbyMember[], 'LOBBY_MEMBER_DISCONNECTED'> {
    const members: ConnectedLobbyMember[] = []
    // Iterating the roster, not the seats: this order decides who gets which start tile.
    for (const member of this.lobby.members) {
      const socket = this.seats.requireConnectionId(member.user.userId)
        .andThen((connectionId) => requireSocket(this.io, connectionId))
      if (socket.isErr()) return err('LOBBY_MEMBER_DISCONNECTED')
      members.push({ ...member, connectionId: socket.value.id })
    }
    return ok(members)
  }

  private notePresence(userId: string, presence: SeatPresence): void {
    if (presence === 'ABSENT') {
      this.releaseSeat(userId)
      return
    }
    this.announceLobby()
  }

  announceLobby(exceptConnectionId?: string): void {
    const audience = this.io.to(this.room)
    const lobby = presentLobby(this)
    if (exceptConnectionId === undefined) audience.emit('lobby.updated', { lobby })
    else audience.except(exceptConnectionId).emit('lobby.updated', { lobby })
  }
}
