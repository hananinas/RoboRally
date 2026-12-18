/*
 * Author: Abid - s252729
 */

import { useState } from 'react'
import { MAX_UPGRADES_PER_KIND, type UpgradeCard, type UpgradeName } from '@robo-rally/game-events'
import { cardPresentation } from '../program/cardInstructions.ts'
import UpgradeIcon from './UpgradeIcon.tsx'
import './UpgradeList.css'

export const upgradePresentation: Record<UpgradeName, { label: string; effect: string }> = {
  HOVER_UNIT: { label: 'Hover Unit', effect: 'Cross pits safely unless you stop on one.' },
  RECHARGE: { label: 'Recharge', effect: 'Gain 3 energy when used.' },
  FIREWALL: { label: 'Firewall', effect: 'Take no SPAM damage when you reboot.' },
  MEMORY_STICK: { label: 'Memory Stick', effect: 'Draw one extra programming card each round.' },
  DOUBLE_BARREL_LASER: { label: 'Double Barrel Laser', effect: 'Deal 1 extra SPAM damage when your laser hits a robot.' },
  SANDBOX_ROUTINE: { ...cardPresentation.SANDBOX_ROUTINE, effect: 'Choose a move or turn when this runs.' },
  WEASEL_ROUTINE: { ...cardPresentation.WEASEL_ROUTINE, effect: 'Choose left, right or a U-turn when this runs.' },
  SPEED_ROUTINE: { ...cardPresentation.SPEED_ROUTINE, effect: 'Move forward 3 spaces.' },
  REPEAT_ROUTINE: { ...cardPresentation.REPEAT_ROUTINE, effect: 'Repeat the previous register.' },
  ENERGY_ROUTINE: { ...cardPresentation.ENERGY_ROUTINE, effect: 'Gain 1 energy when this card runs.' },
}

export function upgradeNames(upgrades: readonly UpgradeCard[]): string {
  return upgrades.map(({ upgrade }) => upgradePresentation[upgrade].label).join(', ')
}

const groups = { PERMANENT: 'Installed', TEMPORARY: 'Single use', ROUTINE: 'Routines in deck' } as const

export default function UpgradeList({ upgrades, onUse, useDisabled }: {
  upgrades: readonly UpgradeCard[]
  onUse?: (card: UpgradeCard) => void
  useDisabled?: boolean
}) {
  const [detail, setDetail] = useState<string | null>(null)
  return (Object.keys(groups) as UpgradeCard['kind'][]).map((kind) => {
    const items = upgrades.filter((card) => card.kind === kind)
    if (!items.length) return null
    const selected = items.find((card) => card.cardId === detail)
    const slots = kind === 'ROUTINE' ? [...new Map(items.map(card => [card.upgrade, card])).values()] : items
    return (
      <section className="player-panel__detail inventory" data-kind={kind} key={kind}>
        <h2>{groups[kind]}</h2>
        <div className="inventory__slots">
          {slots.map((card) => {
            const count = kind === 'ROUTINE' ? items.filter(item => item.upgrade === card.upgrade).length : 1
            const label = upgradePresentation[card.upgrade].label
            return (
              <button type="button" className="inventory__slot" key={card.cardId} title={label}
                aria-label={count > 1 ? `${label} ×${count}` : label} aria-expanded={card === selected}
                onClick={() => setDetail(card === selected ? null : card.cardId)}>
                <UpgradeIcon upgrade={card.upgrade} />
                {count > 1 && <b>{count}</b>}
              </button>
            )
          })}
          {kind !== 'ROUTINE' && Array.from({ length: MAX_UPGRADES_PER_KIND - items.length }, (_, i) =>
            <span className="inventory__slot" key={i} aria-hidden="true" />)}
        </div>
        {selected && (
          <div className="inventory__detail">
            <strong>{upgradePresentation[selected.upgrade].label}</strong> {upgradePresentation[selected.upgrade].effect}
            {kind === 'TEMPORARY' && onUse && (
              <button type="button" disabled={useDisabled} onClick={() => onUse(selected)}>
                Use {upgradePresentation[selected.upgrade].label}
              </button>
            )}
          </div>
        )}
      </section>
    )
  })
}
