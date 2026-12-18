import { routines, type Routine } from './instructions.js'
import { z } from 'zod'
import type { GameId, PlayerId } from './payloads.js'

// A player holds at most three permanent and three temporary upgrades (2016 Game Guide, p. 5).
export const MAX_UPGRADES_PER_KIND = 3

export type UpgradeName =
  | 'RECHARGE' | 'HOVER_UNIT' | 'FIREWALL' | 'MEMORY_STICK' | 'DOUBLE_BARREL_LASER'
  | Routine

export function isRoutine(upgrade: UpgradeName): upgrade is Routine {
  return routines.some(routine => routine === upgrade)
}

export type UpgradeKind = 'PERMANENT' | 'TEMPORARY' | 'ROUTINE'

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

// The cards for sale and the player whose turn it is to buy or pass, in priority order;
// buyerId is null once every player has had a turn.
export type UpgradeShop = Readonly<{
  cards: readonly UpgradeCard[]
  buyerId: PlayerId | null
}>

export type UpgradeShopChanged = Readonly<{ gameId: GameId; shop: UpgradeShop }>

export const buyUpgradeSchema = z.strictObject({ cardId: z.uuid() }).readonly()
export type BuyUpgrade = z.infer<typeof buyUpgradeSchema>

export type BuyUpgradeResult = Readonly<{
  outcome:
    | 'ACCEPTED'
    | 'INVALID_REQUEST'
    | 'NOT_A_MEMBER'
    | 'PLAYER_NOT_IN_GAME'
    | 'WRONG_PHASE'
    | 'NOT_YOUR_TURN'
    | 'CARD_NOT_IN_SHOP'
    | 'NOT_ENOUGH_ENERGY'
    | 'UPGRADE_SLOTS_FULL'
    | 'ALREADY_OWNED'
    | 'GAME_PAUSED'
    | 'GAME_ABORTED'
    | 'GAME_FINISHED'
    | 'INTERNAL_ERROR'
}>

// A bought upgrade, with the buyer's energy after paying for it.
export type UpgradeBought = Readonly<{
  gameId: GameId
  playerId: PlayerId
  card: UpgradeCard
  energy: number
}>
