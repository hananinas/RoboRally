import type { UpgradeCardId } from '@/domain/game/ids'

export type UpgradeName = 'RECHARGE' | 'HOVER_UNIT'
export type UpgradeKind = 'PERMANENT' | 'TEMPORARY'

// A robot holds at most three upgrades of each kind (2016 Game Guide, p. 5).
export const MAX_UPGRADES_PER_KIND = 3

// Kind and energy cost of each upgrade (2016 Game Guide: Hover Unit p. 27, Recharge p. 30).
export const UPGRADE_CATALOG = {
  HOVER_UNIT: { kind: 'PERMANENT', cost: 1 },
  RECHARGE: { kind: 'TEMPORARY', cost: 0 },
} as const satisfies Record<UpgradeName, Readonly<{ kind: UpgradeKind; cost: number }>>

export class UpgradeCard {
  constructor(readonly id: UpgradeCardId, readonly upgrade: UpgradeName) {}

  get kind(): UpgradeKind {
    return UPGRADE_CATALOG[this.upgrade].kind
  }

  get cost(): number {
    return UPGRADE_CATALOG[this.upgrade].cost
  }
}
