import { type Result } from 'neverthrow'
import type { SeatPresence, User } from '@robo-rally/game-events'
import type { GameId } from '@/domain/game/index'
import type { StoredGame, StoredSeat } from '@/infra/GameRepository'
import { logError } from '@/logger'
import type { CatalogMap } from '@/maps/MapCatalog'
import type { GameSocket, GameSocketServer } from '@/transport/socketio/gameServer'
import { presentAssembly } from '@/transport/socketio/presenters/assemblyPresenter'
import { Seats } from '@/transport/socketio/seats'

export const RECONNECT_GRACE_MS = 10_000

export type ConnectedAssemblySeat = Readonly<{ seat: StoredSeat; socket: GameSocket }>

export class AssemblySession {
  readonly storedGame: StoredGame
  readonly map: CatalogMap
  readonly #io: GameSocketServer
  readonly #room: string
  readonly #seats = new Seats<{ user: User }>()
  readonly #pendingReturns = new Map<string, ReturnType<typeof setTimeout>>()
  #ownerUserId: string
  #onUnattended: (() => void) | undefined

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

  closeWhenUnattended(onUnattended: () => void): void {
    this.#onUnattended = onUnattended
  }

  isMember(socket: GameSocket): Result<void, 'NOT_A_MEMBER'> {
    return this.#seats.activeSeat(socket.data.user.userId, socket.id).map(() => undefined)
  }

  presenceOf(userId: string): SeatPresence {
    const seat = this.#seats.get(userId)
    if (seat !== undefined && seat.connectionId !== null) return 'CONNECTED'
    return this.#pendingReturns.has(userId) ? 'RECONNECTING' : 'ABSENT'
  }

  anyReconnecting(): boolean {
    return this.#pendingReturns.size > 0
  }

  isUnattended(): boolean {
    return this.storedGame.seats.every((seat) => this.presenceOf(seat.userId) === 'ABSENT')
  }

  attach(socket: GameSocket): Result<void, 'ALREADY_HAS_MEMBERSHIP' | 'INTERNAL_ERROR'> {
    const { userId } = socket.data.user
    return this.#seats.bind(userId, socket.id).map(({ reconnected }) => {
      this.#stopWaitingFor(userId)
      if (this.presenceOf(this.#ownerUserId) === 'ABSENT') this.#ownerUserId = userId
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
    return this.storedGame.seats.filter((seat) => this.presenceOf(seat.userId) === 'ABSENT')
  }

  leaveRoom(socket: GameSocket): void {
    void socket.leave(this.#room)
  }

  markDisconnected(socket: GameSocket): void {
    const { userId } = socket.data.user
    if (this.isMember(socket).isErr()) return
    this.#seats.unbind(userId)
    this.#pendingReturns.set(userId, setTimeout(() => this.#giveUpWaitingFor(userId), RECONNECT_GRACE_MS).unref())
    this.#announceAssembly()
  }

  detach(socket: GameSocket): Result<void, 'NOT_A_MEMBER'> {
    const { userId } = socket.data.user
    return this.isMember(socket).map(() => {
      this.leaveRoom(socket)
      this.#seats.unbind(userId)
      this.#handOverIfOwnerLeft(userId)
      this.#announceAssembly()
    })
  }

  /** Runs on the reconnect-grace timer: an escaping throw there would take the process down. */
  #giveUpWaitingFor(userId: string): void {
    try {
      this.#pendingReturns.delete(userId)
      this.#handOverIfOwnerLeft(userId)
      this.#announceAssembly()
      if (this.isUnattended()) this.#onUnattended?.()
    } catch (error) {
      logError('Failed to give an assembly seat up', error, { gameId: this.gameId, userId })
    }
  }

  #stopWaitingFor(userId: string): void {
    clearTimeout(this.#pendingReturns.get(userId))
    this.#pendingReturns.delete(userId)
  }

  #handOverIfOwnerLeft(userId: string): void {
    if (userId !== this.#ownerUserId) return
    const next = this.#seats.values().find((seat) => seat.connectionId !== null)
    if (next) this.#ownerUserId = next.user.userId
  }

  #announceAssembly(): void {
    this.#io.to(this.#room).emit('game.assemblyUpdated', { assembly: presentAssembly(this) })
  }
}
