/*
 * Authors: 
 * Malte Janssen - s254294
 * Nathan Dane - s244832
 * Bence Gattyan - s204773
 */

import { randomUUID } from 'node:crypto'
import { Game, initialGame, type PlayerId } from '@/domain/game/index'
import type { ConnectedAssemblySeat } from '@/application/assembly/AssemblySession'
import type { AssemblySession } from '@/application/assembly/AssemblySession'
import type { ConnectedLobbyMember } from '@/application/lobby/LobbySession'
import type { LobbySession } from '@/application/lobby/LobbySession'
import { GameSession } from '@/application/game/GameSession'
import type { MembershipRegistry } from '@/application/MembershipRegistry'
import type { Publish } from '@/application/events'
import type { GameRepository } from '@/infra/GameRepository'

export type CreateGameDeps = Readonly<{
  publish: Publish
  membershipRegistry: MembershipRegistry
  gameRepository: GameRepository
}>

function restoredPlayer(game: Game, playerId: PlayerId) {
  const player = game.players.find((candidate) => candidate.id === playerId)
  if (player === undefined) throw new Error(`Restored no player for seat ${playerId}`)
  return player
}

export function startGame(
  deps: CreateGameDeps,
  lobbySession: LobbySession,
  connectedMembers: readonly ConnectedLobbyMember[],
): GameSession {
  const { lobby, map } = lobbySession
  const game = Game.fromSnapshot({
    id: randomUUID(),
    name: lobby.name,
    board: map.board,
    snapshot: initialGame(map.board, connectedMembers.length),
  })
  const players = game.players
  if (players.length !== connectedMembers.length) {
    throw new Error('The new game seated a different number of players than the lobby holds')
  }
  const gameSession = new GameSession(deps.publish, game, deps.gameRepository, map.id)
  gameSession.attach(connectedMembers.map(({ user, robotDesignId, colorHex, connectionId }, index) => ({
    user, player: players[index]!, robotDesignId, colorHex, connectionId,
  })))
  deps.membershipRegistry.replaceLobbyWithGame(lobbySession, gameSession)
  return gameSession
}

export function restartStoredGame(
  deps: CreateGameDeps,
  assembly: AssemblySession,
  connected: readonly ConnectedAssemblySeat[],
): GameSession {
  const { storedGame, map } = assembly
  const game = Game.fromSnapshot({
    id: storedGame.id,
    name: storedGame.name,
    board: map.board,
    snapshot: {
      completedRounds: storedGame.completedRounds,
      players: connected.map(({ seat }) => seat.player),
      upgradeShop: storedGame.upgradeShop,
      energyCubes: storedGame.energyCubes,
    },
  })
  const gameSession = new GameSession(deps.publish, game, deps.gameRepository, map.id)
  gameSession.attach(connected.map(({ seat, connectionId }) => ({
    user: { userId: seat.userId, username: seat.username },
    player: restoredPlayer(game, seat.player.playerId),
    robotDesignId: seat.robotDesignId,
    colorHex: seat.colorHex,
    connectionId,
  })))
  for (const seat of assembly.absentSeats()) {
    deps.gameRepository.markPlayerLeft(assembly.gameId, seat.player.playerId)
  }
  deps.membershipRegistry.replaceAssemblyWithGame(assembly, gameSession)
  return gameSession
}
