import { z } from 'zod'
import type { GameId, PlayerId } from './payloads.js'

export type PendingDecision = Readonly<{
  id: string
  playerId: PlayerId
  options: readonly string[]
}>

export type DecisionChanged = Readonly<{
  gameId: GameId
  waitingForDecision: PlayerId | null
  pendingDecision?: PendingDecision
}>

export const decisionReplySchema = z.strictObject({
  decisionId: z.uuid(),
  option: z.string().min(1),
}).readonly()

export type DecisionReply = z.infer<typeof decisionReplySchema>

export type DecisionReplyResult = Readonly<{
  outcome: 'ACCEPTED' | 'INVALID_REQUEST' | 'NOT_A_MEMBER' | 'INVALID_DECISION' | 'INTERNAL_ERROR'
    | 'GAME_PAUSED' | 'GAME_ABORTED' | 'GAME_FINISHED' | 'WRONG_PHASE'
}>
