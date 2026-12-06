import { z } from 'zod'
import type { GameId, PlayerId } from './payloads.js'

export type UpgradeName = 'RECHARGE' | 'HOVER_UNIT'
export type UpgradeKind = 'PERMANENT' | 'TEMPORARY'

// One upgrade card; PERMANENT stays installed, TEMPORARY is used once with upgrade.use.
export type UpgradeCard = Readonly<{
  cardId: string
  upgrade: UpgradeName
  kind: UpgradeKind
  cost: number
}>

export const useUpgradeSchema = z.strictObject({ cardId: z.uuid() }).readonly()
export type UseUpgrade = z.infer<typeof useUpgradeSchema>

export type UseUpgradeResult = Readonly<{
  outcome:
    | 'ACCEPTED'
    | 'INVALID_REQUEST'
    | 'NOT_A_MEMBER'
    | 'PLAYER_NOT_IN_GAME'
    | 'WRONG_PHASE'
    | 'UPGRADE_NOT_OWNED'
    | 'ROBOT_REBOOTED'
    | 'GAME_PAUSED'
    | 'GAME_ABORTED'
    | 'GAME_FINISHED'
    | 'INTERNAL_ERROR'
}>

// A used temporary upgrade, now discarded, with the player's energy after its effect.
export type UpgradeUsed = Readonly<{
  gameId: GameId
  playerId: PlayerId
  card: UpgradeCard
  energy: number
}>
