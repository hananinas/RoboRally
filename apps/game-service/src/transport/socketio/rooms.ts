/*
 * Author: Malte Janssen - s254294
 */

import type { GameId, PlayerId } from '@/domain/game/index'
import type { GameSession } from '@/application/game/GameSession'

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

/** The game's rooms this user belongs in, empty when they hold no seat. */
export function gameRoomsFor(session: GameSession, userId: string): string[] {
  const playerId = session.playerIdOf(userId)
  return playerId === undefined ? [] : [publicRoom(session.gameId), playerRoom(session.gameId, playerId)]
}
