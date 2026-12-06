import type { UpgradeCard, UpgradeName } from '@robo-rally/game-events'

// Names and effects as printed on the cards (2016 Game Guide: Hover Unit p. 27, Recharge p. 30).
export const upgradePresentation: Record<UpgradeName, { label: string; effect: string }> = {
  HOVER_UNIT: { label: 'Hover Unit', effect: 'Pass over pits' },
  RECHARGE: { label: 'Recharge', effect: 'Gain 3 energy' },
}

export function upgradeNames(upgrades: readonly UpgradeCard[]): string {
  return upgrades.map(({ upgrade }) => upgradePresentation[upgrade].label).join(', ')
}

// A player's upgrades. With onUse, each temporary upgrade gets a button that uses it.
export default function UpgradeList({ upgrades, onUse, useDisabled }: {
  upgrades: readonly UpgradeCard[]
  onUse?: (card: UpgradeCard) => void
  useDisabled?: boolean
}) {
  if (upgrades.length === 0) return <span className="upgrade-list__empty">None</span>
  return (
    <ul className="upgrade-list" aria-label="Upgrades">
      {upgrades.map((card) => {
        const { label, effect } = upgradePresentation[card.upgrade]
        return (
          <li key={card.cardId} className="upgrade-list__item" data-kind={card.kind.toLowerCase()}>
            <span className="upgrade-list__name" title={effect}>{label}</span>
            {card.kind === 'TEMPORARY' && onUse && (
              <button
                type="button"
                className="upgrade-list__use"
                disabled={useDisabled}
                aria-label={`Use ${label}: ${effect}`}
                onClick={() => onUse(card)}
              >
                Use
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
