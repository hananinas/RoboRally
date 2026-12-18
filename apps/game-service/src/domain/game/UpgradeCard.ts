import type { UpgradeKind, UpgradeName } from '@robo-rally/game-events'
import type { UpgradeCardId } from '@/domain/game/ids'

export type { UpgradeKind, UpgradeName } from '@robo-rally/game-events'

// Kind and energy cost of each upgrade (2016 Game Guide: Hover Unit p. 27, Recharge p. 30).
export const UPGRADE_CATALOG = {
  HOVER_UNIT: { kind: 'PERMANENT', cost: 1 },
  RECHARGE: { kind: 'TEMPORARY', cost: 0, energy: 3 },
} as const satisfies Record<UpgradeName, Readonly<{ kind: UpgradeKind; cost: number; energy?: number }>>

export class UpgradeCard {
  constructor(readonly id: UpgradeCardId, readonly upgrade: UpgradeName) {}

  get kind(): UpgradeKind {
    return UPGRADE_CATALOG[this.upgrade].kind
  }

  get cost(): number {
    return UPGRADE_CATALOG[this.upgrade].cost
  }
}
