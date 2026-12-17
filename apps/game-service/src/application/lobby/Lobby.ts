/*
 * Authors:
 * Malte Janssen - s254294
 * Nathan Dane - s244832
 * Pratha - s261483
 */

import { randomUUID } from 'node:crypto'
import { err, ok, type Result } from 'neverthrow'
import type { RobotDesignId, User } from '@robo-rally/game-events'

export type LobbyMember = { user: User; robotDesignId: RobotDesignId; colorHex: string }

export type Palette = readonly [string, ...string[]]

export type Designs = readonly [RobotDesignId, ...RobotDesignId[]]

export class Lobby {
  readonly lobbyId: string
  readonly name: string
  readonly mapId: string
  readonly maxPlayers: number
  private readonly membersById = new Map<string, LobbyMember>()
  private readonly designs: Designs
  private readonly palette: Palette

  constructor(
    name: string | undefined,
    map: Readonly<{ id: string; maxPlayers: number }>,
    owner: User,
    designs: Designs,
    palette: Palette,
  ) {
    this.lobbyId = randomUUID()
    this.name = name ?? `Lobby ${this.lobbyId.slice(0, 8)}`
    this.mapId = map.id
    this.maxPlayers = Math.min(map.maxPlayers, palette.length)
    this.designs = designs
    this.palette = palette
    this.membersById.set(owner.userId, { user: owner, robotDesignId: designs[0], colorHex: palette[0] })
  }

  get size(): number {
    return this.membersById.size
  }

  get ownerUserId(): string {
    return this.membersById.keys().next().value!
  }

  get members(): LobbyMember[] {
    return [...this.membersById.values()]
  }

  getMember(userId: string): LobbyMember | undefined {
    return this.membersById.get(userId)
  }

  addMember(user: User): Result<void, 'FULL'> {
    if (this.membersById.size >= this.maxPlayers) return err('FULL')
    const takenColors = new Set([...this.membersById.values()].map((m) => m.colorHex))
    const colorHex = this.palette.find((hex) => !takenColors.has(hex))
    if (colorHex === undefined) return err('FULL')
    this.membersById.set(user.userId, { user, robotDesignId: this.designs[0], colorHex })
    return ok()
  }

  selectRobot(userId: string, robotDesignId: RobotDesignId): 'OK' | 'NOT_OFFERED' {
    if (!this.designs.includes(robotDesignId)) return 'NOT_OFFERED'
    const member = this.membersById.get(userId)
    if (member) member.robotDesignId = robotDesignId
    return 'OK'
  }

  selectColor(userId: string, colorHex: string): 'OK' | 'TAKEN' {
    const member = this.membersById.get(userId)
    if (!member) return 'TAKEN'

    if (!this.palette.includes(colorHex)) return 'TAKEN'

    const isColorTaken = [...this.membersById.values()].some(
      (m) => m.user.userId !== userId && m.colorHex === colorHex
    )
    if (isColorTaken) return 'TAKEN'

    member.colorHex = colorHex
    return 'OK'
  }

  removeMember(userId: string): void {
    this.membersById.delete(userId)
  }
}
