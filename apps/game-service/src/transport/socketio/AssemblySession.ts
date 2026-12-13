import { type Result } from 'neverthrow'
import type { User } from '@robo-rally/game-events'
import type { GameId } from '@/domain/game/index'
import type { StoredGame, StoredSeat } from '@/infra/GameRepository'
import type { CatalogMap } from '@/maps/MapCatalog'
import type { GameSocket, GameSocketServer } from '@/transport/socketio/gameServer'
import { presentAssembly } from '@/transport/socketio/presenters/assemblyPresenter'
import { Seats } from '@/transport/socketio/seats'

export type ConnectedAssemblySeat = Readonly<{ seat: StoredSeat; socket: GameSocket }>

export class AssemblySession {
  readonly storedGame: StoredGame
  readonly map: CatalogMap
  readonly #io: GameSocketServer
  readonly #room: string
  readonly #seats = new Seats<{ user: User }>()
  #ownerUserId: string

  constructor(io: GameSocketServer, storedGame: StoredGame, map: CatalogMap, ownerUserId: string) {
    this.#io = io
    this.storedGame = storedGame
    this.map = map
    this.#room = `assembly:${storedGame.id}`
    this.#ownerUserId = ownerUserId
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

  isMember(socket: GameSocket): Result<void, 'NOT_A_MEMBER'> {
    return this.#seats.activeSeat(socket.data.user.userId, socket.id).map(() => undefined)
  }

  isConnected(userId: string): boolean {
    const seat = this.#seats.get(userId)
    return seat !== undefined && seat.connectionId !== null
  }

  attach(socket: GameSocket): Result<void, 'ALREADY_HAS_MEMBERSHIP' | 'INTERNAL_ERROR'> {
    return this.#seats.bind(socket.data.user.userId, socket.id).map(({ reconnected }) => {
      if (!reconnected) return
      void socket.join(this.#room)
      this.#announceAssembly()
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
    return this.storedGame.seats.filter((seat) => this.#seats.requireSocket(this.#io, seat.userId).isErr())
  }

  leaveRoom(socket: GameSocket): void {
    void socket.leave(this.#room)
  }

  markDisconnected(socket: GameSocket): void {
    if (this.isMember(socket).isErr()) return
    this.#release(socket.data.user.userId)
  }

  detach(socket: GameSocket): Result<void, 'NOT_A_MEMBER'> {
    return this.isMember(socket).map(() => {
      this.leaveRoom(socket)
      this.#release(socket.data.user.userId)
    })
  }

  #release(userId: string): void {
    this.#seats.unbind(userId)
    if (userId === this.#ownerUserId) this.#passOwnership()
    this.#announceAssembly()
  }

  #passOwnership(): void {
    const next = this.#seats.values().find((seat) => seat.connectionId !== null)
    if (next) this.#ownerUserId = next.user.userId
  }

  #announceAssembly(): void {
    this.#io.to(this.#room).emit('game.assemblyUpdated', { assembly: presentAssembly(this) })
  }
}
