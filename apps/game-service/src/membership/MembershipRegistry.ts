import type { AssemblySession } from '@/transport/socketio/AssemblySession'
import type { GameSession } from '@/transport/socketio/gameSession/GameSession'
import type { LobbySession } from '@/transport/socketio/LobbySession'

export type ActiveMembership =
  | { kind: 'lobby'; lobbyId: string }
  | { kind: 'game'; gameId: string }
  | { kind: 'assembly'; gameId: string }

function membershipId(membership: ActiveMembership): string {
  return membership.kind === 'lobby' ? membership.lobbyId : membership.gameId
}

function sameMembership(held: ActiveMembership, entering: ActiveMembership): boolean {
  return held.kind === entering.kind && membershipId(held) === membershipId(entering)
}

export class MembershipRegistry {
  private readonly gamesById = new Map<string, GameSession>()
  private readonly lobbiesById = new Map<string, LobbySession>()
  private readonly assembliesById = new Map<string, AssemblySession>()
  private readonly activeMembershipsByUser = new Map<string, ActiveMembership>()

  get lobbies(): LobbySession[] {
    return [...this.lobbiesById.values()]
  }

  get games(): GameSession[] {
    return [...this.gamesById.values()]
  }

  getCurrentGame(userId: string): GameSession | undefined {
    const membership = this.activeMembershipsByUser.get(userId)
    return membership?.kind === 'game' ? this.gamesById.get(membership.gameId) : undefined
  }

  getCurrentLobby(userId: string): LobbySession | undefined {
    const membership = this.activeMembershipsByUser.get(userId)
    return membership?.kind === 'lobby' ? this.lobbiesById.get(membership.lobbyId) : undefined
  }

  getCurrentAssembly(userId: string): AssemblySession | undefined {
    const membership = this.activeMembershipsByUser.get(userId)
    return membership?.kind === 'assembly' ? this.assembliesById.get(membership.gameId) : undefined
  }

  getActiveMembership(userId: string): ActiveMembership | undefined {
    return this.activeMembershipsByUser.get(userId)
  }

  enterMembership(userId: string, membership: ActiveMembership): void {
    const held = this.activeMembershipsByUser.get(userId)
    if (held && !sameMembership(held, membership)) {
      throw new Error(`${userId} already holds a ${held.kind} membership`)
    }
    this.activeMembershipsByUser.set(userId, membership)
  }

  clearActiveMembership(userId: string): void {
    this.activeMembershipsByUser.delete(userId)
  }

  getLobby(lobbyId: string): LobbySession | undefined {
    return this.lobbiesById.get(lobbyId)
  }

  addLobby(lobbySession: LobbySession): void {
    this.lobbiesById.set(lobbySession.lobby.lobbyId, lobbySession)
    lobbySession.setHandlers({
      onSeatReleased: (userId) => this.clearActiveMembership(userId),
      onUnattended: () => this.removeLobby(lobbySession.lobby.lobbyId),
    })
  }

  removeLobby(lobbyId: string): void {
    this.lobbiesById.delete(lobbyId)
    this.releaseMembershipsMatching((membership) => membership.kind === 'lobby' && membership.lobbyId === lobbyId)
  }

  getGame(gameId: string): GameSession | undefined {
    return this.gamesById.get(gameId)
  }

  removeGame(gameId: string): void {
    this.gamesById.delete(gameId)
    this.releaseMembershipsMatching((membership) => membership.kind === 'game' && membership.gameId === gameId)
  }

  getAssembly(gameId: string): AssemblySession | undefined {
    return this.assembliesById.get(gameId)
  }

  addAssembly(assemblySession: AssemblySession): void {
    this.assembliesById.set(assemblySession.gameId, assemblySession)
    assemblySession.setHandlers({
      onUnattended: () => {
        if (this.getAssembly(assemblySession.gameId) !== assemblySession) return
        this.removeAssembly(assemblySession.gameId)
      },
    })
  }

  removeAssembly(gameId: string): void {
    this.assembliesById.get(gameId)?.announceClosed()
    this.assembliesById.delete(gameId)
    this.releaseMembershipsMatching((membership) => membership.kind === 'assembly' && membership.gameId === gameId)
  }

  private releaseMembershipsMatching(matches: (membership: ActiveMembership) => boolean): void {
    for (const [userId, membership] of this.activeMembershipsByUser) {
      if (matches(membership)) this.activeMembershipsByUser.delete(userId)
    }
  }

  promoteAssemblyToGame(assemblySession: AssemblySession, gameSession: GameSession): void {
    this.registerGame(gameSession)
    this.removeAssembly(assemblySession.gameId)
  }

  promoteLobbyToGame(lobbySession: LobbySession, gameSession: GameSession): void {
    this.registerGame(gameSession)
    this.removeLobby(lobbySession.lobby.lobbyId)
  }

  private registerGame(gameSession: GameSession): void {
    this.gamesById.set(gameSession.game.id, gameSession)
    for (const userId of gameSession.memberUserIds) {
      this.activeMembershipsByUser.set(userId, { kind: 'game', gameId: gameSession.game.id })
    }
    const evict = () => {
      if (this.getGame(gameSession.game.id) !== gameSession) return
      this.removeGame(gameSession.game.id)
      gameSession.dispose()
    }
    gameSession.setHandlers({ onUnattended: evict, onAdjourned: evict })
  }
}
