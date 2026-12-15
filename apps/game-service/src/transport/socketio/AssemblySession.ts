import { type Result } from 'neverthrow'
import type { SeatPresence, User } from '@robo-rally/game-events'
import type { GameId } from '@/domain/game/index'
import type { StoredGame, StoredSeat } from '@/infra/GameRepository'
import type { CatalogMap } from '@/maps/MapCatalog'
import { requireSocket } from '@/transport/socketio/connection/socketConnection'
import { assemblyRoom, userRoom } from '@/transport/socketio/rooms'
import type { GameSocketServer } from '@/transport/socketio/gameServer'
import { presentAssembly } from '@/transport/socketio/presenters/assemblyPresenter'
import { Seats, type SessionHandlers } from '@/transport/socketio/seats'

export const RECONNECT_GRACE_MS = 10_000

export type ConnectedAssemblySeat = Readonly<{ seat: StoredSeat; connectionId: string }>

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
    this.#room = assemblyRoom(storedGame.id)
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

  get room(): string {
    return this.#room
  }

  get ownerUserId(): string {
    return this.#ownerUserId
  }

  setHandlers(handlers: SessionHandlers): void {
    this.#handlers = handlers
  }

  requireActiveSeat(userId: string, connectionId: string): Result<void, 'NOT_A_MEMBER'> {
    return this.#seats.requireActiveSeat(userId, connectionId).map(() => undefined)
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

  attach(userId: string, connectionId: string): Result<void, 'ALREADY_HAS_MEMBERSHIP' | 'INTERNAL_ERROR'> {
    return this.#seats.bind(userId, connectionId).map(() => {
      if (this.presenceOf(this.#ownerUserId) === 'ABSENT') this.#ownerUserId = userId
    })
  }

  connectedSeats(): readonly ConnectedAssemblySeat[] {
    const connected: ConnectedAssemblySeat[] = []
    for (const seat of this.storedGame.seats) {
      const socket = this.#seats.requireConnectionId(seat.userId)
        .andThen((connectionId) => requireSocket(this.#io, connectionId))
      if (socket.isOk()) connected.push({ seat, connectionId: socket.value.id })
    }
    return connected
  }

  absentSeats(): readonly StoredSeat[] {
    return this.storedGame.seats.filter((seat) => this.presenceOf(seat.userId) === 'ABSENT')
  }

  markDisconnected(userId: string, connectionId: string): void {
    if (this.requireActiveSeat(userId, connectionId).isErr()) return
    this.#seats.connectionLost(userId)
  }

  detach(userId: string, connectionId: string): Result<void, 'NOT_A_MEMBER'> {
    return this.requireActiveSeat(userId, connectionId).map(() => {
      this.#seats.steppedAway(userId)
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
    const payload = { assembly: presentAssembly(this) }
    this.#io.to(this.#room).emit('game.assemblyUpdated', payload)
    for (const room of this.#absentHolderRooms()) this.#io.to(room).emit('game.assemblyUpdated', payload)
  }
}
