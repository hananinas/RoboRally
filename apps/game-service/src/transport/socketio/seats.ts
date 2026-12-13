import { err, ok, type Result } from 'neverthrow'
import type { SeatPresence, User } from '@robo-rally/game-events'
import { logError } from '@/logger'
import type { GameSocket, GameSocketServer } from '@/transport/socketio/gameServer'

/** An occupant and the connection currently bound to its seat. `null` means none is bound. */
export type Seated<T> = T & { connectionId: string | null }

export type Bound<T> = {
  seat: Seated<T>
  /** Whether the seat had no connection bound, so the occupant is returning rather than repeating. */
  reconnected: boolean
}

export type SessionHandlers = Readonly<{
  onSeatReleased?: (userId: string) => void
  /** No seat is held or waited for. */
  onUnattended?: () => void
}>

export type SeatsOptions = Readonly<{
  /** How long a seat is kept for its occupant after a lost connection. */
  graceMs: number
  onPresenceChanged: (userId: string, presence: SeatPresence) => void
  /** Omitted where seats are released rather than kept, so emptying them is not the same event. */
  onUnattended?: () => void
}>

export class Seats<T extends { user: User }> {
  private readonly byUserId = new Map<string, Seated<T>>()
  private readonly waits = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly options: SeatsOptions | undefined

  /** Without options there is no grace and no reporting: a seat is only held or absent. */
  constructor(options?: SeatsOptions) {
    this.options = options
  }

  get size(): number {
    return this.byUserId.size
  }

  /** Read-only, so a caller cannot rebind a seat behind `bind`'s back. */
  values(): readonly Readonly<Seated<T>>[] {
    return [...this.byUserId.values()]
  }

  /** The seat, whether or not a connection is bound to it. */
  get(userId: string): Seated<T> | undefined {
    return this.byUserId.get(userId)
  }

  /** The seat, but only when this connection is the one bound to it. */
  activeSeat(userId: string, connectionId: string): Result<Seated<T>, 'NOT_A_MEMBER'> {
    const seat = this.byUserId.get(userId)
    return seat?.connectionId === connectionId ? ok(seat) : err('NOT_A_MEMBER')
  }

  /** The open connection holding this seat. */
  requireSocket(io: GameSocketServer, userId: string): Result<GameSocket, 'NOT_CONNECTED'> {
    const connectionId = this.byUserId.get(userId)?.connectionId
    if (connectionId === undefined || connectionId === null) return err('NOT_CONNECTED')
    const socket = io.sockets.sockets.get(connectionId)
    return socket?.connected ? ok(socket) : err('NOT_CONNECTED')
  }

  /** Whether a different connection of this user currently holds the seat. */
  boundElsewhere(userId: string, connectionId: string): boolean {
    const bound = this.byUserId.get(userId)?.connectionId
    return bound !== undefined && bound !== null && bound !== connectionId
  }

  presenceOf(userId: string): SeatPresence {
    const seat = this.byUserId.get(userId)
    if (seat !== undefined && seat.connectionId !== null) return 'CONNECTED'
    return this.waits.has(userId) ? 'RECONNECTING' : 'ABSENT'
  }

  anyReconnecting(): boolean {
    return this.waits.size > 0
  }

  isUnattended(): boolean {
    return this.size > 0 && this.values().every((seat) => this.presenceOf(seat.user.userId) === 'ABSENT')
  }

  anyUnbound(): boolean {
    return this.values().some((seat) => seat.connectionId === null)
  }

  allUnbound(): boolean {
    return this.values().every((seat) => seat.connectionId === null)
  }

  add(seat: Seated<T>): void {
    this.byUserId.set(seat.user.userId, seat)
  }

  remove(userId: string): void {
    this.cancelWait(userId)
    this.byUserId.delete(userId)
  }

  /** Binds a connection, refusing while another of the user's connections holds the seat. */
  bind(userId: string, connectionId: string): Result<Bound<T>, 'ALREADY_HAS_MEMBERSHIP' | 'INTERNAL_ERROR'> {
    const seat = this.byUserId.get(userId)
    if (!seat) return err('INTERNAL_ERROR')
    if (seat.connectionId !== null && seat.connectionId !== connectionId) return err('ALREADY_HAS_MEMBERSHIP')
    const reconnected = seat.connectionId === null
    seat.connectionId = connectionId
    this.cancelWait(userId)
    if (reconnected) this.options?.onPresenceChanged(userId, 'CONNECTED')
    return ok({ seat, reconnected })
  }

  /** The connection is gone while the seat stays theirs. Reports whether one was bound. */
  connectionLost(userId: string): boolean {
    if (!this.clearConnection(userId)) return false
    if (this.options === undefined) return true
    const { graceMs, onPresenceChanged } = this.options
    this.waits.set(userId, setTimeout(() => this.waitExpired(userId), graceMs).unref())
    onPresenceChanged(userId, 'RECONNECTING')
    return true
  }

  /** The occupant has said they are going, so the seat stays theirs but nobody waits. */
  steppedAway(userId: string): void {
    this.clearConnection(userId)
    this.cancelWait(userId)
    this.options?.onPresenceChanged(userId, 'ABSENT')
  }

  private clearConnection(userId: string): boolean {
    const seat = this.byUserId.get(userId)
    if (!seat || seat.connectionId === null) return false
    seat.connectionId = null
    return true
  }

  private cancelWait(userId: string): void {
    clearTimeout(this.waits.get(userId))
    this.waits.delete(userId)
  }

  private waitExpired(userId: string): void {
    const options = this.options
    if (options === undefined) return
    try {
      this.waits.delete(userId)
      options.onPresenceChanged(userId, 'ABSENT')
      if (this.isUnattended()) options.onUnattended?.()
    } catch (error) {
      logError('Failed to give a seat up', error, { userId })
    }
  }
}
