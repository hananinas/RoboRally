/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 * Nathan Dane - s244832
 * Malte Janssen - s254294
 * Pratha - s261483
 * Hanan Choudhary Hadayat- s253866
 * Eirik Sigurstein - s242338
 * Charlie Goddard - s245415
 */

import { z } from 'zod'
import type { GameId, PlayerId } from './payloads.js'

export const voteSchema = z.strictObject({ proposalId: z.uuid(), inFavour: z.boolean() }).readonly()
export type Vote = z.infer<typeof voteSchema>

export type VoteAction =
  | Readonly<{ kind: 'KICK_DISCONNECTED_PLAYER'; targetPlayerId: PlayerId }>
  | Readonly<{ kind: 'ADJOURN_GAME' }>

export type VoteProposal = Readonly<{
  proposalId: string
  action: VoteAction
  voters: readonly PlayerId[]
  votesRequired: number
}>

export type VotesChanged = Readonly<{
  gameId: GameId
  proposals: readonly VoteProposal[]
}>

export type VoteResult = Readonly<{
  outcome: 'ACCEPTED' | 'PROPOSAL_CLOSED' | 'NOT_A_MEMBER' | 'INVALID_REQUEST' | 'INTERNAL_ERROR'
}>
