import { type Result } from 'neverthrow'
import type { SeatPresence, User } from '@robo-rally/game-events'
import type { GameId } from '@/domain/game/index'
import type { StoredGame, StoredSeat } from '@/infra/GameRepository'
import type { CatalogMap } from '@/maps/MapCatalog'
import { userRoom } from '@/transport/socketio/connection/socketConnection'
import type { GameSocket, GameSocketServer } from '@/transport/socketio/gameServer'
import { presentAssembly } from '@/transport/socketio/presenters/assemblyPresenter'
import { Seats, type SessionHandlers } from '@/transport/socketio/seats'

export const RECONNECT_GRACE_MS = 10_000

export type ConnectedAssemblySeat = Readonly<{ seat: StoredSeat; socket: GameSocket }>

export class AssemblySession {
  readonly storedGame: StoredGame
  readonly map: CatalogMap
  readonly #io: GameSocketServer
  readonly #room: string
  readonly #seats: Seats<{ user: User }>
  #ownerUserId: string
  #handlers: SessionHandlers = {}

  constructor(io: GameSocketServer, storedGame: StoredGame, map: CatalogMap, ownerUserId: string) {
    this.#io = io
    this.storedGame = storedGame
    this.map = map
    this.#room = `assembly:${storedGame.id}`
    this.#ownerUserId = ownerUserId
    this.#seats = new Seats<{ user: User }>({
      graceMs: RECONNECT_GRACE_MS,
      onPresenceChanged: (userId, presence) => this.#notePresence(userId, presence),
      onUnattended: () => this.#handlers.onUnattended?.(),
    })
    for (const seat of storedGame.seats) {
      this.#seats.add({ user: { userId: seat.userId, username: seat.username }, connectionId: null })
    }
  }

  get gameId(): GameId {
    return this.storedGame.id
  }

  get ownerUserId(): string {
    return this.#ownerUserId
  }

  setHandlers(handlers: SessionHandlers): void {
    this.#handlers = handlers
  }

  isMember(socket: GameSocket): Result<void, 'NOT_A_MEMBER'> {
    return this.#seats.activeSeat(socket.data.user.userId, socket.id).map(() => undefined)
  }

  presenceOf(userId: string): SeatPresence {
    return this.#seats.presenceOf(userId)
  }

  anyReconnecting(): boolean {
    return this.#seats.anyReconnecting()
  }

  isUnattended(): boolean {
    return this.#seats.isUnattended()
  }

  attach(socket: GameSocket): Result<void, 'ALREADY_HAS_MEMBERSHIP' | 'INTERNAL_ERROR'> {
    const { userId } = socket.data.user
    return this.#seats.bind(userId, socket.id).map(({ reconnected }) => {
      if (this.presenceOf(this.#ownerUserId) === 'ABSENT') this.#ownerUserId = userId
      if (reconnected) void socket.join(this.#room)
    })
  }

  connectedSeats(): readonly ConnectedAssemblySeat[] {
    const connected: ConnectedAssemblySeat[] = []
    for (const seat of this.storedGame.seats) {
      const socket = this.#seats.requireSocket(this.#io, seat.userId)
      if (socket.isOk()) connected.push({ seat, socket: socket.value })
    }
    return connected
  }

  absentSeats(): readonly StoredSeat[] {
    return this.storedGame.seats.filter((seat) => this.presenceOf(seat.userId) === 'ABSENT')
  }

  leaveRoom(socket: GameSocket): void {
    void socket.leave(this.#room)
  }

  markDisconnected(socket: GameSocket): void {
    if (this.isMember(socket).isErr()) return
    this.#seats.connectionLost(socket.data.user.userId)
  }

  detach(socket: GameSocket): Result<void, 'NOT_A_MEMBER'> {
    return this.isMember(socket).map(() => {
      this.leaveRoom(socket)
      this.#seats.steppedAway(socket.data.user.userId)
    })
  }

  #notePresence(userId: string, presence: SeatPresence): void {
    if (presence === 'ABSENT') this.#handOverIfOwnerLeft(userId)
    this.#announceAssembly()
  }

  #handOverIfOwnerLeft(userId: string): void {
    if (userId !== this.#ownerUserId) return
    const next = this.#seats.values().find((seat) => seat.connectionId !== null)
    if (next) this.#ownerUserId = next.user.userId
  }

  announceOpened(openedByUsername: string): void {
    const payload = {
      gameId: this.gameId, name: this.storedGame.name, mapId: this.map.id, openedByUsername,
    }
    for (const room of this.#absentHolderRooms()) this.#io.to(room).emit('game.assemblyOpened', payload)
  }

  announceClosed(): void {
    const payload = { gameId: this.gameId }
    for (const room of this.#absentHolderRooms()) this.#io.to(room).emit('game.assemblyClosed', payload)
  }

  #absentHolderRooms(): readonly string[] {
    return this.storedGame.seats
      .filter((seat) => this.#seats.presenceOf(seat.userId) !== 'CONNECTED')
      .map((seat) => userRoom(seat.userId))
  }

  #announceAssembly(): void {
    this.#io.to(this.#room).emit('game.assemblyUpdated', { assembly: presentAssembly(this) })
  }
}
