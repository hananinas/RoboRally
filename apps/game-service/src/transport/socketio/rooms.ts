import type { GameId, PlayerId } from '@/domain/game/ids'

export function publicRoom(gameId: GameId): string {
  return `game:${gameId}:public`
}

export function playerRoom(gameId: GameId, playerId: PlayerId): string {
  return `game:${gameId}:player:${playerId}`
}

export function lobbyRoom(lobbyId: string): string {
  return `lobby:${lobbyId}`
}

export function assemblyRoom(gameId: GameId): string {
  return `assembly:${gameId}`
}

export function userRoom(userId: string): string {
  return `user:${userId}`
}
