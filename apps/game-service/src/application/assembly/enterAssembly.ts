/*
 * Author: Malte Janssen - s254294
 */

import { err, ok, type Result } from 'neverthrow'
import type { User } from '@robo-rally/game-events'
import type { GameId } from '@/domain/game/index'
import { AssemblySession } from '@/application/assembly/AssemblySession'
import type { MembershipRegistry } from '@/application/MembershipRegistry'
import type { Publish } from '@/application/events'
import type { GameRepository, LoadGameError, SeatError } from '@/infra/GameRepository'
import type { MapCatalog } from '@/infra/MapCatalog'

export type EnterAssemblyDeps = Readonly<{
  publish: Publish
  membershipRegistry: MembershipRegistry
  gameRepository: GameRepository
  mapCatalog: MapCatalog
}>

export type EnterAssemblyFailure =
  | LoadGameError
  | SeatError
  | 'ALREADY_HAS_MEMBERSHIP'
  | 'BOARD_UNAVAILABLE'
  | 'INTERNAL_ERROR'

export function enterAssembly(
  deps: EnterAssemblyDeps,
  user: User,
  gameId: GameId,
  connectionId: string,
): Result<AssemblySession, EnterAssemblyFailure> {
  const { gameRepository, mapCatalog, membershipRegistry } = deps
  return gameRepository.loadGame(gameId)
    .andThen((storedGame) => gameRepository.requireSeat(gameId, user.userId).map(() => storedGame))
    .andThen<AssemblySession, EnterAssemblyFailure>((storedGame) => {
      const held = membershipRegistry.getActiveMembership(user.userId)
      if (held && !(held.kind === 'assembly' && held.gameId === gameId)) return err('ALREADY_HAS_MEMBERSHIP')
      const existing = membershipRegistry.getAssembly(gameId)
      return (existing
        ? ok(existing)
        : mapCatalog.requireMap(storedGame.mapId)
          .mapErr((): EnterAssemblyFailure => 'BOARD_UNAVAILABLE')
          .map((map) => new AssemblySession(deps.publish, storedGame, map, user.userId)))
        .andThen((reopened) => reopened.attach(user.userId, connectionId).map(() => {
          if (existing === undefined) membershipRegistry.addAssembly(reopened)
          membershipRegistry.enterMembership(user.userId, { kind: 'assembly', gameId })
          return reopened
        }))
    })
}
