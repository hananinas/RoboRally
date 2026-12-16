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
