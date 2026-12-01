import {
  decisionReplySchema,
  emptyRequestSchema,
  submitProgramSchema,
  updateRegistersSchema,
  type EmptyRequest,
  type DecisionReply,
  type DecisionReplyResult,
  type LeaveResult,
  type ProgramResult,
  type SubmitProgram,
  type UpdateRegisters,
  type UpdateRegistersResult,
  type User,
} from '@robo-rally/game-events'
import { err, ok } from 'neverthrow'
import { withValidatedRequest } from '@/socket/utilities/withValidatedRequest'
import type { GameSocket, SocketContext } from '@/socket/gameServer'
import { publishProgramFinalized } from '@/socket/gameSession/programFinalization'
import { presentRegistersChanged } from '@/socket/presenters/gamePresenter'

function resolveActiveMember(context: SocketContext, socket: GameSocket, user: User) {
  const gameSession = context.registry.getCurrentGame(user.userId)
  if (!gameSession) return err({ outcome: 'NOT_A_MEMBER' as const })
  return gameSession.isMember(socket)
    .map((seat) => ({ gameSession, player: seat.player }))
    .mapErr(() => ({ outcome: 'NOT_A_MEMBER' as const }))
}

export function handleDecisionReply(
  context: SocketContext,
  socket: GameSocket,
  payload: DecisionReply,
  acknowledge: (result: DecisionReplyResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.replyToDecision', schema: decisionReplySchema, payload, acknowledge,
    resolve: (user) => resolveActiveMember(context, socket, user),
    run: ({ gameSession, player }, ack) => {
      const result = gameSession.game.respondToDecision(player.id, payload.decisionId, payload.option)
      if (result.isErr()) return ack({ outcome: result.error })
      ack({ outcome: 'ACCEPTED' })
      gameSession.actionScheduler.scheduleNextAction()
    },
  })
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
      if (result.isErr()) return ack({ outcome: result.error })
      ack({ outcome: 'ACCEPTED' })
      publishProgramFinalized(gameSession, result.value, 'SUBMITTED')
      gameSession.noteProgramSubmitted()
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
      const gameSession = context.registry.getCurrentGame(user.userId)
      return gameSession ? ok({ user, gameSession }) : err({ outcome: 'GAME_NOT_FOUND' as const })
    },
    run: ({ user, gameSession }, ack) => {
      const result = gameSession.leave(socket)
      if (result.isErr()) return ack({ outcome: 'GAME_NOT_FOUND' })
      context.registry.clearActiveMembership(user.userId)
      ack({ outcome: 'LEFT' })
      if (gameSession.seatCount === 0) {
        gameSession.actionScheduler.stop()
        context.registry.removeGame(gameSession.game.id)
      }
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
      if (result.isErr()) return ack({ outcome: result.error })
      ack({ outcome: 'ACCEPTED' })
      gameSession.io.to(gameSession.publicRoom).emit('game.registersChanged', presentRegistersChanged(gameSession.game, player))
    },
  })
}
