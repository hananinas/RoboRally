import {
  emptyRequestSchema,
  submitProgramSchema,
  updateRegistersSchema,
  type DecisionResult,
  type SubmitDecisions,
  voteSchema,
  type EmptyRequest,
  type LeaveResult,
  type ProgramResult,
  type SubmitProgram,
  type UpdateRegisters,
  type UpdateRegistersResult,
  type UpgradeDoneResult,
  type User,
  type Vote,
  type VoteResult,
} from '@robo-rally/game-events'
import { err, ok } from 'neverthrow'
import { z } from 'zod'
import { withValidatedRequest } from '@/transport/socketio/utilities/withValidatedRequest'
import type { GameSocket, SocketContext } from '@/transport/socketio/gameServer'
import { publishProgramFinalized } from '@/transport/socketio/gameSession/programFinalization'
import { presentRegistersChanged } from '@/transport/socketio/presenters/gamePresenter'

function excludeAbandoned<T extends string>(error: T): Exclude<T, 'GAME_ABANDONED'> {
  if (error === 'GAME_ABANDONED') throw new Error('A member cannot act on an abandoned game')
  return error as Exclude<T, 'GAME_ABANDONED'>
}

function resolveActiveMember(context: SocketContext, socket: GameSocket, user: User) {
  const gameSession = context.membershipRegistry.getCurrentGame(user.userId)
  if (!gameSession) return err({ outcome: 'NOT_A_MEMBER' as const })
  return gameSession.requireActiveSeat(user.userId, socket.id)
    .map((seat) => ({ gameSession, player: seat.player }))
    .mapErr(() => ({ outcome: 'NOT_A_MEMBER' as const }))
}

export function handleSubmitProgram(
  context: SocketContext,
  socket: GameSocket,
  payload: SubmitProgram,
  acknowledge: (result: ProgramResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'program.submit', schema: submitProgramSchema, payload, acknowledge,
    resolve: (user) => resolveActiveMember(context, socket, user),
    run: ({ gameSession, player }, ack) => {
      const result = gameSession.expireProgrammingIfDue().andThen(() => gameSession.game.submitProgram(player.id, payload.cardIds))
      if (result.isErr()) return ack({ outcome: excludeAbandoned(result.error) })
      ack({ outcome: 'ACCEPTED' })
      publishProgramFinalized(gameSession, result.value, 'SUBMITTED')
      gameSession.noteProgramSubmitted()
    },
  })
}

export function handleUpgradeDone(
  context: SocketContext,
  socket: GameSocket,
  payload: EmptyRequest,
  acknowledge: (result: UpgradeDoneResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'upgrade.done', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => resolveActiveMember(context, socket, user),
    run: ({ gameSession, player }, ack) => {
      const result = gameSession.game.markUpgradeDone(player.id)
      if (result.isErr()) return ack({ outcome: excludeAbandoned(result.error) })
      ack({ outcome: 'ACCEPTED' })
      gameSession.io.to(gameSession.publicRoom).emit('upgrade.playerDone', { gameId: gameSession.game.id, playerId: player.id })
      gameSession.noteUpgradeDone(result.value)
    },
  })
}

export function handleVote(
  context: SocketContext,
  socket: GameSocket,
  payload: Vote,
  acknowledge: (result: VoteResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.vote', schema: voteSchema, payload, acknowledge,
    resolve: (user) => resolveActiveMember(context, socket, user),
    run: ({ gameSession, player }, ack) => {
      const result = gameSession.castVote(player, payload.proposalId, payload.inFavour)
      if (result.isErr()) return ack({ outcome: result.error })
      const change = result.value
      for (const userId of change?.removedUserIds ?? []) context.membershipRegistry.clearActiveMembership(userId)
      ack({ outcome: 'ACCEPTED' })
      change?.announce()
    },
  })
}

export function handleLeaveGame(
  context: SocketContext,
  socket: GameSocket,
  payload: EmptyRequest,
  acknowledge: (result: LeaveResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.leave', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => {
      const gameSession = context.membershipRegistry.getCurrentGame(user.userId)
      return gameSession ? ok(gameSession) : err({ outcome: 'GAME_NOT_FOUND' as const })
    },
    run: (gameSession, ack) => {
      const { userId } = socket.data.user
      const rooms = gameSession.roomsFor(userId)
      const result = gameSession.leave(userId, socket.id)
      if (result.isErr()) return ack({ outcome: 'GAME_NOT_FOUND' })
      for (const room of rooms) void socket.leave(room)
      const departures = result.value
      for (const userId of departures.removedUserIds) context.membershipRegistry.clearActiveMembership(userId)
      ack({ outcome: 'LEFT' })
      if (gameSession.seatCount === 0) {
        gameSession.dispose()
        context.membershipRegistry.removeGame(gameSession.game.id)
      }
      departures.announce()
    },
  })
}

export function handleUpdateRegisters(
  context: SocketContext,
  socket: GameSocket,
  payload: UpdateRegisters,
  acknowledge: (result: UpdateRegistersResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.updateRegisters', schema: updateRegistersSchema, payload, acknowledge,
    resolve: (user) => resolveActiveMember(context, socket, user),
    run: ({ gameSession, player }, ack) => {
      const result = gameSession.expireProgrammingIfDue().andThen(() => gameSession.game.updateRegisters(player.id, payload.cardIds))
      if (result.isErr()) return ack({ outcome: excludeAbandoned(result.error) })
      ack({ outcome: 'ACCEPTED' })
      gameSession.io.to(gameSession.publicRoom).emit('game.registersChanged', presentRegistersChanged(gameSession.game, player))
    },
  })
}

const submitDecisionsSchema = z.strictObject({
  groupId: z.uuid(),
  answers: z.array(z.strictObject({ decisionId: z.uuid(), option: z.string().min(1) })),
})

export function handleSubmitDecisions(
  context: SocketContext,
  socket: GameSocket,
  payload: SubmitDecisions,
  acknowledge: (result: DecisionResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.submitDecisions', schema: submitDecisionsSchema, payload, acknowledge,
    resolve: (user, choice) => resolveActiveMember(context, socket, user)
      .map((member) => ({ ...member, choice })),
    run: ({ gameSession, player, choice }, ack) => {
      const result = gameSession.game.submitDecisions(player.id, choice)
      if (result.isErr()) return ack({ outcome: excludeAbandoned(result.error) })
      ack({ outcome: 'ACCEPTED' })
      gameSession.actionScheduler.scheduleNextAction(result.value)
    },
  })
}
