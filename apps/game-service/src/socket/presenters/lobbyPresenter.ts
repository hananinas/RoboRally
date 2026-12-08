import type { LobbyState, LobbySummary, MapSummary } from '@robo-rally/game-events'
import { COLOR_PALETTE } from '@robo-rally/game-events'
import { robotCatalog } from '@/domain/game/robotCatalog'
import { Lobby } from '@/domain/lobby/Lobby'
import type { CatalogMap } from '@/maps/MapCatalog'
import type { LobbySession } from '@/socket/LobbySession'

function presentMap(map: CatalogMap): MapSummary {
  return {
    id: map.id,
    name: map.name,
    icon: map.icon,
    difficulty: map.difficulty,
    gameLength: map.gameLength,
    width: map.board.width,
    height: map.board.height,
  }
}

export function presentBoardMaps(maps: readonly CatalogMap[]): readonly MapSummary[] {
  return maps.map(presentMap)
}

export function presentLobbySummary(lobby: Lobby, map: CatalogMap): LobbySummary {
  return {
    lobbyId: lobby.lobbyId,
    name: lobby.name,
    map: presentMap(map),
    playerCount: lobby.size,
    maxPlayers: lobby.maxPlayers,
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
