import { ok } from 'neverthrow'
import { gameRequestSchema, type GameRequest, type ReopenResult, type User } from '@robo-rally/game-events'
import type { GameId } from '@/domain/game/index'
import { AssemblySession } from '@/transport/socketio/AssemblySession'
import type { GameSocket, SocketContext } from '@/transport/socketio/gameServer'
import { presentAssembly } from '@/transport/socketio/presenters/assemblyPresenter'
import { withValidatedRequest } from '@/transport/socketio/utilities/withValidatedRequest'

function resolveReopening(context: SocketContext, user: User, gameId: GameId) {
  const { gameRepository, membershipRegistry, mapCatalog } = context
  return gameRepository.loadGame(gameId)
    .andThen((storedGame) => gameRepository.requireSeat(gameId, user.userId).map(() => storedGame))
    .andThen((storedGame) => {
      const assembly = membershipRegistry.getAssembly(gameId)
      return (assembly
        ? ok(assembly.map)
        : mapCatalog.requireMap(storedGame.mapId).mapErr(() => 'BOARD_UNAVAILABLE' as const))
        .map((map) => ({ user, gameId, assembly, storedGame, map }))
    })
    .mapErr((outcome) => ({ outcome }))
}

export function handleReopenGame(
  context: SocketContext,
  socket: GameSocket,
  payload: GameRequest,
  acknowledge: (result: ReopenResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.reopen', schema: gameRequestSchema, payload, acknowledge,
    resolve: (user, data) => resolveReopening(context, user, data.gameId),
    run: ({ user, gameId, assembly, storedGame, map }, ack) => {
      const membership = context.membershipRegistry.getActiveMembership(user.userId)
      if (membership && !(membership.kind === 'assembly' && membership.gameId === gameId)) {
        return ack({ outcome: 'ALREADY_HAS_MEMBERSHIP' })
      }
      const reopened = assembly ?? new AssemblySession(context.io, storedGame, map, user.userId)
      const attached = reopened.attach(socket)
      if (attached.isErr()) return ack({ outcome: attached.error })
      if (assembly === undefined) context.membershipRegistry.addAssembly(reopened)
      context.membershipRegistry.setActiveMembership(user.userId, { kind: 'assembly', gameId })
      ack({ outcome: 'ASSEMBLING', assembly: presentAssembly(reopened) })
    },
  })
}
