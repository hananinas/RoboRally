import { err, ok, type Result } from 'neverthrow'
import type { SeatPresence, User } from '@robo-rally/game-events'
import { Lobby, type LobbyMember } from '@/domain/lobby/Lobby'
import { requireSocket } from '@/transport/socketio/connection/socketConnection'
import type { GameSocket, GameSocketServer } from '@/transport/socketio/gameServer'
import type { CatalogMap } from '@/maps/MapCatalog'
import { presentLobby } from '@/transport/socketio/presenters/lobbyPresenter'
import { lobbyRoom } from '@/transport/socketio/rooms'
import { Seats, type SessionHandlers } from '@/transport/socketio/seats'

/** A roster entry resolved to a live socket, for seating the lobby into a game. */
export type ConnectedLobbyMember = LobbyMember & { socket: GameSocket }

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

  isMember(socket: GameSocket): Result<void, 'NOT_A_MEMBER'> {
    return this.seats.activeSeat(socket.data.user.userId, socket.id).map(() => undefined)
  }

  /** Whether this member has a connection bound to their seat, rather than one being held for them. */
  isConnected(userId: string): boolean {
    return this.seats.presenceOf(userId) === 'CONNECTED'
  }

  /** Joins the room and seats the member against this connection. */
  attach(socket: GameSocket): boolean {
    if (!this.lobby.getMember(socket.data.user.userId)) return false
    void socket.join(this.room)
    this.seats.add({ user: socket.data.user, connectionId: socket.id })
    return true
  }

  join(socket: GameSocket): Result<void, 'FULL'> {
    return this.lobby.addMember(socket.data.user).map(() => {
      this.attach(socket)
      this.announceLobby()
    })
  }

  markDisconnected(socket: GameSocket): void {
    if (this.isMember(socket).isErr()) return
    this.seats.connectionLost(socket.data.user.userId)
  }

  reattach(socket: GameSocket): Result<void, 'ALREADY_HAS_MEMBERSHIP' | 'INTERNAL_ERROR'> {
    const bound = this.seats.bind(socket.data.user.userId, socket.id)
    if (bound.isErr()) return err(bound.error)
    if (bound.value.reconnected) void socket.join(this.room)
    return ok(undefined)
  }

  /** Gives a seat up by user id, so a member can be dropped without a socket of their own. */
  releaseSeat(userId: string): void {
    this.seats.remove(userId)
    this.lobby.removeMember(userId)
    this.handlers.onSeatReleased?.(userId)
    if (this.lobby.size === 0) this.handlers.onUnattended?.()
    else this.announceLobby()
  }

  leave(socket: GameSocket): void {
    // Out of the room first, so the roster update does not reach the member who is leaving.
    this.leaveRoom(socket)
    this.releaseSeat(socket.data.user.userId)
  }

  resolveConnectedMembers(): Result<ConnectedLobbyMember[], 'LOBBY_MEMBER_DISCONNECTED'> {
    const members: ConnectedLobbyMember[] = []
    // Iterating the roster, not the seats: this order decides who gets which start tile.
    for (const member of this.lobby.members) {
      const socket = this.seats.requireConnectionId(member.user.userId)
        .andThen((connectionId) => requireSocket(this.io, connectionId))
      if (socket.isErr()) return err('LOBBY_MEMBER_DISCONNECTED')
      members.push({ ...member, socket: socket.value })
    }
    return ok(members)
  }

  /** Removes the socket from the lobby room. Does not close the connection. */
  leaveRoom(socket: GameSocket): void {
    void socket.leave(this.room)
  }

  private notePresence(userId: string, presence: SeatPresence): void {
    if (presence === 'ABSENT') {
      this.releaseSeat(userId)
      return
    }
    this.announceLobby()
  }

  private announceLobby(): void {
    this.io.to(this.room).emit('lobby.updated', { lobby: presentLobby(this) })
  }
}
