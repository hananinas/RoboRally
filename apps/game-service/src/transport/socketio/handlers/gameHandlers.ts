/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 * Nathan Dane - s244832
 * Malte Janssen - s254294
 * Hanan Choudhary Hadayat- s253866
 * Eirik Sigurstein - s242338
 */

import {
  emptyRequestSchema,
  submitProgramSchema,
  updateRegistersSchema,
  upgradeRequestSchema,
  voteSchema,
  type BuyUpgradeResult,
  type DecisionResult,
  type SubmitDecisions,
  type EmptyRequest,
  type LeaveResult,
  type ProgramResult,
  type SubmitProgram,
  type UpdateRegisters,
  type UpdateRegistersResult,
  type UpgradeDoneResult,
  type UpgradeRequest,
  type UseUpgradeResult,
  type User,
  type Vote,
  type VoteResult,
} from '@robo-rally/game-events'
import { err, ok } from 'neverthrow'
import { z } from 'zod'
import { withValidatedRequest } from '@/transport/socketio/requests/withValidatedRequest'
import type { Socket, SocketContext } from '@/transport/socketio/socketGateway'
import { gameRoomsFor } from '@/transport/socketio/rooms'

function excludeAbandoned<T extends string>(error: T): Exclude<T, 'GAME_ABANDONED'> {
  if (error === 'GAME_ABANDONED') throw new Error('A member cannot act on an abandoned game')
  return error as Exclude<T, 'GAME_ABANDONED'>
}

function resolveActiveMember(context: SocketContext, socket: Socket, user: User) {
  const gameSession = context.membershipRegistry.getCurrentGame(user.userId)
  if (!gameSession) return err({ outcome: 'NOT_A_MEMBER' as const })
  return gameSession.requireActiveSeat(user.userId, socket.id)
    .map((seat) => ({ gameSession, playerId: seat.player.id }))
    .mapErr(() => ({ outcome: 'NOT_A_MEMBER' as const }))
}

export function handleSubmitProgram(
  context: SocketContext,
  socket: Socket,
  payload: SubmitProgram,
  acknowledge: (result: ProgramResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'program.submit', schema: submitProgramSchema, payload, acknowledge,
    resolve: (user) => resolveActiveMember(context, socket, user),
    run: ({ gameSession, playerId }, ack) => {
      gameSession.submitProgram(playerId, payload.cardIds).match((announce) => {
        ack({ outcome: 'ACCEPTED' })
        announce()
      }, (error) => ack({ outcome: excludeAbandoned(error) }))
    },
  })
}

export function handleUpgradeDone(
  context: SocketContext,
  socket: Socket,
  payload: EmptyRequest,
  acknowledge: (result: UpgradeDoneResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'upgrade.done', schema: emptyRequestSchema, payload, acknowledge,
    resolve: (user) => resolveActiveMember(context, socket, user),
    run: ({ gameSession, playerId }, ack) => {
      gameSession.markUpgradeDone(playerId).match((announce) => {
        ack({ outcome: 'ACCEPTED' })
        announce()
      }, (error) => ack({ outcome: excludeAbandoned(error) }))
    },
  })
}

export function handleVote(
  context: SocketContext,
  socket: Socket,
  payload: Vote,
  acknowledge: (result: VoteResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.vote', schema: voteSchema, payload, acknowledge,
    resolve: (user) => resolveActiveMember(context, socket, user),
    run: ({ gameSession, playerId }, ack) => {
      gameSession.castVote(playerId, payload.proposalId, payload.inFavour).match((change) => {
        for (const userId of change?.removedUserIds ?? []) context.membershipRegistry.clearActiveMembership(userId)
        ack({ outcome: 'ACCEPTED' })
        change?.announce()
      }, (error) => ack({ outcome: error }))
    },
  })
}

export function handleLeaveGame(
  context: SocketContext,
  socket: Socket,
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
      const rooms = gameRoomsFor(gameSession, userId)
      gameSession.leave(userId, socket.id).match((departures) => {
        for (const room of rooms) void socket.leave(room)
        for (const left of departures.removedUserIds) context.membershipRegistry.clearActiveMembership(left)
        ack({ outcome: 'LEFT' })
        if (gameSession.seatCount === 0) {
          gameSession.dispose()
          context.membershipRegistry.removeGame(gameSession.gameId)
        }
        departures.announce()
      }, () => ack({ outcome: 'GAME_NOT_FOUND' }))
    },
  })
}

export function handleUpdateRegisters(
  context: SocketContext,
  socket: Socket,
  payload: UpdateRegisters,
  acknowledge: (result: UpdateRegistersResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.updateRegisters', schema: updateRegistersSchema, payload, acknowledge,
    resolve: (user) => resolveActiveMember(context, socket, user),
    run: ({ gameSession, playerId }, ack) => {
      gameSession.updateRegisters(playerId, payload.cardIds).match((announce) => {
        ack({ outcome: 'ACCEPTED' })
        announce()
      }, (error) => ack({ outcome: excludeAbandoned(error) }))
    },
  })
}

const submitDecisionsSchema = z.strictObject({
  groupId: z.uuid(),
  answers: z.array(z.strictObject({ decisionId: z.uuid(), option: z.string().min(1) })),
})

export function handleSubmitDecisions(
  context: SocketContext,
  socket: Socket,
  payload: SubmitDecisions,
  acknowledge: (result: DecisionResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'game.submitDecisions', schema: submitDecisionsSchema, payload, acknowledge,
    resolve: (user, choice) => resolveActiveMember(context, socket, user)
      .map((member) => ({ ...member, choice })),
    run: ({ gameSession, playerId, choice }, ack) => {
      gameSession.submitDecisions(playerId, choice).match((announce) => {
        ack({ outcome: 'ACCEPTED' })
        announce()
      }, (error) => ack({ outcome: excludeAbandoned(error) }))
    },
  })
}

export function handleUseUpgrade(
  context: SocketContext,
  socket: Socket,
  payload: UpgradeRequest,
  acknowledge: (result: UseUpgradeResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'upgrade.use', schema: upgradeRequestSchema, payload, acknowledge,
    resolve: (user) => resolveActiveMember(context, socket, user),
    run: ({ gameSession, playerId }, ack) => {
      gameSession.useUpgrade(playerId, payload.cardId).match((announce) => {
        ack({ outcome: 'ACCEPTED' })
        announce()
      }, (error) => ack({ outcome: excludeAbandoned(error) }))
    },
  })
}

export function handleBuyUpgrade(
  context: SocketContext,
  socket: Socket,
  payload: UpgradeRequest,
  acknowledge: (result: BuyUpgradeResult) => void,
): void {
  withValidatedRequest({
    socket, command: 'upgrade.buy', schema: upgradeRequestSchema, payload, acknowledge,
    resolve: (user) => resolveActiveMember(context, socket, user),
    run: ({ gameSession, playerId }, ack) => {
      gameSession.buyUpgrade(playerId, payload.cardId).match((announce) => {
        ack({ outcome: 'ACCEPTED' })
        announce()
      }, (error) => ack({ outcome: excludeAbandoned(error) }))
    },
  })
}
