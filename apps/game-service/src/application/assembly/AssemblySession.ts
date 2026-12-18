/*
 * Author: Malte Janssen - s254294
 */

import { err, ok, type Result } from 'neverthrow'
import type { SeatPresence, User } from '@robo-rally/game-events'
import type { GameId } from '@/domain/game/index'
import type { StoredGame, StoredSeat } from '@/infra/GameRepository'
import type { CatalogMap } from '@/infra/MapCatalog'
import type { Publish } from '@/application/events'
import { Seats, type SessionHandlers } from '@/application/seats'

export const RECONNECT_GRACE_MS = 10_000

export type ConnectedAssemblySeat = Readonly<{ seat: StoredSeat; connectionId: string }>

export class AssemblySession {
  readonly storedGame: StoredGame
  readonly map: CatalogMap
  readonly #publish: Publish
  readonly #seats: Seats<{ user: User }>
  #ownerUserId: string
  #handlers: SessionHandlers = {}

  constructor(publish: Publish, storedGame: StoredGame, map: CatalogMap, ownerUserId: string) {
    this.#publish = publish
    this.storedGame = storedGame
    this.map = map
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

  resolveStartSeats(absentUserIds: readonly string[]): Result<ConnectedAssemblySeat[], 'MEMBER_RECONNECTING' | 'ROSTER_CHANGED'> {
    if (this.anyReconnecting()) return err('MEMBER_RECONNECTING')
    const confirmed = new Set(absentUserIds)
    const connected: ConnectedAssemblySeat[] = []
    for (const seat of this.storedGame.seats) {
      const connectionId = this.#seats.requireConnectionId(seat.userId)
      if (connectionId.isOk()) connected.push({ seat, connectionId: connectionId.value })
      else if (!confirmed.delete(seat.userId)) return err('ROSTER_CHANGED')
    }
    return confirmed.size === 0 ? ok(connected) : err('ROSTER_CHANGED')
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
    this.#publish({ kind: 'assemblyClosed', gameId: this.gameId, absentUserIds: this.#absentHolderUserIds() })
  }

  #absentHolderUserIds(): readonly string[] {
    return this.storedGame.seats
      .filter((seat) => this.#seats.presenceOf(seat.userId) !== 'CONNECTED')
      .map((seat) => seat.userId)
  }

  #announceAssembly(): void {
    this.#publish({ kind: 'assemblyChanged', session: this, absentUserIds: this.#absentHolderUserIds() })
  }
}
