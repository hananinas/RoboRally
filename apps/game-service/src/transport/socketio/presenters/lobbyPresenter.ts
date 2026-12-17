/*
 * Author: Malte Janssen - s254294
 */

import type { LobbyState, LobbySummary } from '@robo-rally/game-events'
import { Lobby } from '@/application/lobby/Lobby'
import type { CatalogMap } from '@/infra/MapCatalog'
import type { LobbySession } from '@/application/lobby/LobbySession'

export function presentLobbySummary(lobby: Lobby, map: CatalogMap): LobbySummary {
  return {
    lobbyId: lobby.lobbyId,
    name: lobby.name,
    mapId: map.id,
    playerCount: lobby.size,
    maxPlayers: lobby.maxPlayers,
  }
}

export function presentLobby(lobbySession: LobbySession): LobbyState {
  const { lobby, map } = lobbySession
  return {
    ...presentLobbySummary(lobby, map),
    ownerUserId: lobby.ownerUserId,
    players: lobby.members.map(({ user, robotDesignId, colorHex }) => ({
      userId: user.userId,
      username: user.username,
      robotDesignId,
      colorHex,
      connected: lobbySession.isConnected(user.userId),
    })),
  }
}
