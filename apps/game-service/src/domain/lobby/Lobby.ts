import { randomUUID } from 'node:crypto'
import type { RobotSpriteId, User } from '@robo-rally/game-events'

export type LobbyMember = { user: User; robotSpriteId: RobotSpriteId; colorHex?: string }

export class Lobby {
  readonly lobbyId: string
  readonly name: string
  readonly mapId: string
  readonly maxPlayers: number
  private readonly membersById = new Map<string, LobbyMember>()

  constructor(
    name: string | undefined,
    map: Readonly<{ id: string; maxPlayers: number }>,
    owner: User,
    robotSpriteId: RobotSpriteId,
    palette: readonly string[],
  ) {
    this.lobbyId = randomUUID()
    this.name = name ?? `Lobby ${this.lobbyId.slice(0, 8)}`
    this.mapId = map.id
    this.maxPlayers = map.maxPlayers
    this.membersById.set(owner.userId, { user: owner, robotSpriteId, colorHex: palette[0] })
  }

  get size(): number {
    return this.membersById.size
  }

  get ownerUserId(): string {
    return this.membersById.keys().next().value!
  }

  get isFull(): boolean {
    return this.membersById.size >= this.maxPlayers
  }

  get members(): LobbyMember[] {
    return [...this.membersById.values()]
  }

  getMember(userId: string): LobbyMember | undefined {
    return this.membersById.get(userId)
  }

  addMember(user: User, robotSpriteId: RobotSpriteId, palette: readonly string[]): void {
    const takenColors = new Set([...this.membersById.values()].map((m) => m.colorHex).filter(Boolean))
    this.membersById.set(user.userId, {
      user,
      robotSpriteId,
      colorHex: palette.find((hex) => !takenColors.has(hex)),
    })
  }

  selectRobot(userId: string, robotSpriteId: RobotSpriteId): void {
    const member = this.membersById.get(userId)
    if (member) member.robotSpriteId = robotSpriteId
  }

  selectColor(userId: string, colorHex: string, palette: readonly string[]): 'OK' | 'TAKEN' {
    const member = this.membersById.get(userId)
    if (!member) return 'TAKEN'

    if (!palette.includes(colorHex)) return 'TAKEN'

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
