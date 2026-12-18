/*
 * Author: Malte Janssen - s254294
 */

import type { DamageInstruction, Instruction, Orientation } from '@robo-rally/game-events'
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
  replaceUnsold: boolean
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
  upgrades: readonly UpgradeCardSnapshot[]
  hand: readonly CardSnapshot[]
  deck: DeckSnapshot
}>

export type GameSnapshot = Readonly<{
  completedRounds: number
  // Snapshots written before damage cards have no supply to record.
  damageSupply?: Readonly<Record<DamageInstruction, number>>
  players: readonly PlayerSnapshot[]
  // Energy tiles that still hold their cube.
  energyCubes: readonly Readonly<{ x: number; y: number }>[]
  upgradeShop: UpgradeShopSnapshot
}>
