import type { Instruction, Orientation } from '@robo-rally/game-events'
import type { Card } from '@/domain/game/Card'
import type { CardId, PlayerId, UpgradeCardId } from '@/domain/game/ids'
import type { UpgradeCard, UpgradeName } from '@/domain/game/UpgradeCard'

export type CardSnapshot = Readonly<{
  id: CardId
  instruction: Instruction
}>

export function cardSnapshot(card: Card): CardSnapshot {
  return { id: card.id, instruction: card.instruction }
}

export type UpgradeCardSnapshot = Readonly<{
  id: UpgradeCardId
  upgrade: UpgradeName
}>

export function upgradeCardSnapshot(card: UpgradeCard): UpgradeCardSnapshot {
  return { id: card.id, upgrade: card.upgrade }
}

export type UpgradeShopSnapshot = Readonly<{
  cards: readonly UpgradeCardSnapshot[]
  drawPile: readonly UpgradeCardSnapshot[]
  discardPile: readonly UpgradeCardSnapshot[]
}>

export type DeckSnapshot = Readonly<{
  drawPile: readonly CardSnapshot[]
  discardPile: readonly CardSnapshot[]
}>

export type PlayerSnapshot = Readonly<{
  playerId: PlayerId
  position: Readonly<{ x: number; y: number }>
  orientation: Orientation
  lastCheckpoint: number
  energy: number
  // Missing in a game saved before upgrades were stored: the player then holds none.
  upgrades?: readonly UpgradeCardSnapshot[]
  hand: readonly CardSnapshot[]
  deck: DeckSnapshot
}>

export type GameSnapshot = Readonly<{
  completedRounds: number
  players: readonly PlayerSnapshot[]
  // Energy tiles that still hold their cube.
  energyCubes: readonly Readonly<{ x: number; y: number }>[]
  // Missing in a game saved before the shop was stored: the game then gets a fresh upgrade deck.
  upgradeShop?: UpgradeShopSnapshot
}>
