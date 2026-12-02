import type { BoardMapSummary, LobbyState, LobbySummary } from '@robo-rally/game-events'
import { COLOR_PALETTE } from '@robo-rally/game-events'
import { robotCatalog } from '@/domain/game/robotCatalog'
import { Lobby } from '@/domain/lobby/Lobby'
import type { CatalogMap } from '@/maps/MapCatalog'
import type { LobbySession } from '@/socket/LobbySession'

export function presentBoardMaps(maps: readonly CatalogMap[]): readonly BoardMapSummary[] {
  return maps.map((map) => ({
    mapName: map.id,
    name: map.name,
    icon: map.icon,
  }))
}

export function presentLobbySummary(lobby: Lobby, map: CatalogMap): LobbySummary {
  return {
    lobbyId: lobby.lobbyId, name: lobby.name, mapName: map.id,
    mapDisplayName: map.name, mapIcon: map.icon,
    playerCount: lobby.size, maxPlayers: lobby.maxPlayers,
  }
}

export function presentLobby(lobbySession: LobbySession): LobbyState {
  const { lobby, map } = lobbySession
  return {
    ...presentLobbySummary(lobby, map),
    ownerUserId: lobby.ownerUserId,
    players: lobby.members.map(({ user, robotSpriteId, colorHex }) => ({
      userId: user.userId,
      username: user.username,
      robotSpriteId,
      connected: lobbySession.isConnected(user.userId),
      ...(colorHex !== undefined ? { colorHex } : {}),
    })),
    robots: robotCatalog,
    colorPalette: [...COLOR_PALETTE],
  }
}
