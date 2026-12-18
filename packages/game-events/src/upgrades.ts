import { z } from 'zod'
import { routines, type Routine } from './instructions.js'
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

export type PurchaseError = 'ALREADY_OWNED' | 'UPGRADE_SLOTS_FULL' | 'NOT_ENOUGH_ENERGY'
type Offer = Pick<UpgradeCard, 'kind' | 'upgrade' | 'cost'>

// The shop previews the same restrictions the server enforces before charging.
export function purchaseError(card: Offer, energy: number, owned: readonly Offer[]): PurchaseError | null {
  if (card.kind === 'PERMANENT' && owned.some(item => item.upgrade === card.upgrade)) return 'ALREADY_OWNED'
  if (card.kind !== 'ROUTINE' && owned.filter(item => item.kind === card.kind).length >= MAX_UPGRADES_PER_KIND) {
    return 'UPGRADE_SLOTS_FULL'
  }
  return card.cost > energy ? 'NOT_ENOUGH_ENERGY' : null
}

export const upgradeRequestSchema = z.strictObject({ cardId: z.uuid() }).readonly()
export type UpgradeRequest = z.infer<typeof upgradeRequestSchema>

type UpgradeOutcome =
  | 'ACCEPTED'
  | 'INVALID_REQUEST'
  | 'NOT_A_MEMBER'
  | 'PLAYER_NOT_IN_GAME'
  | 'WRONG_PHASE'
  | 'GAME_PAUSED'
  | 'GAME_ABORTED'
  | 'GAME_FINISHED'
  | 'INTERNAL_ERROR'

export type UseUpgradeResult = Readonly<{
  outcome: UpgradeOutcome | 'UPGRADE_NOT_OWNED' | 'ROBOT_REBOOTED'
}>

export type BuyUpgradeResult = Readonly<{
  outcome: UpgradeOutcome | 'NOT_YOUR_TURN' | 'CARD_NOT_IN_SHOP' | PurchaseError
}>

// A purchase or use, with the player's energy after the change.
export type UpgradeChange = Readonly<{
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
