import type { PlayerId, UpgradeCard, UpgradeShop } from '@robo-rally/game-events'
import Panel from './Panel.tsx'
import EnergyCount from './EnergyCount.tsx'
import { upgradePresentation } from './UpgradeList.tsx'

// At most three upgrades of each kind (2016 Game Guide, p. 5).
const MAX_UPGRADES_PER_KIND = 3

// Why the player cannot buy this card, or null when they can. The server checks the same rules.
export function purchaseBlocker(card: UpgradeCard, energy: number, owned: readonly UpgradeCard[]): string | null {
  if (card.kind === 'PERMANENT' && owned.some(({ upgrade }) => upgrade === card.upgrade)) return 'Already installed'
  if (owned.filter(({ kind }) => kind === card.kind).length >= MAX_UPGRADES_PER_KIND) {
    return card.kind === 'PERMANENT' ? 'Permanent slots full' : 'Temporary slots full'
  }
  if (card.cost > energy) return 'Not enough energy'
  return null
}

type Props = {
  shop: UpgradeShop
  playerId: PlayerId | null
  energy: number
  owned: readonly UpgradeCard[]
  buyerName: string
  disabled: boolean
  onBuy: (card: UpgradeCard) => void
}

// The upgrade shop during the upgrade phase: one card per player, bought in priority order.
// Pressing Done both ends the player's turn in the shop and finishes their upgrade phase.
export default function UpgradeShopPanel({ shop, playerId, energy, owned, buyerName, disabled, onBuy }: Props) {
  const myTurn = shop.buyerId !== null && shop.buyerId === playerId
  const status = shop.buyerId === null ? 'Everyone has had a turn'
    : myTurn ? 'Your turn: buy one upgrade, or press Done'
      : `Waiting for ${buyerName} to buy`

  return (
    <Panel className="upgrade-shop">
      <header className="upgrade-shop__header">
        <h2>Upgrade shop</h2>
        <EnergyCount energy={energy} />
      </header>
      {/* Not a live region: the upgrade phase's own status line already announces this screen. */}
      <p className="upgrade-shop__status">{status}</p>
      {shop.cards.length === 0
        ? <p className="upgrade-shop__empty">The shop is empty.</p>
        : (
          <ul className="upgrade-shop__cards" aria-label="Upgrades for sale">
            {shop.cards.map((card) => {
              const { label, effect } = upgradePresentation[card.upgrade]
              const blocker = myTurn ? purchaseBlocker(card, energy, owned) : null
              return (
                <li key={card.cardId} className="upgrade-shop__card" data-kind={card.kind.toLowerCase()}>
                  <span className="upgrade-shop__cost" aria-label={`Costs ${card.cost} energy`}>{card.cost}</span>
                  <span className="upgrade-shop__name">{label}</span>
                  <span className="upgrade-shop__kind">{card.kind === 'PERMANENT' ? 'Permanent' : 'Temporary'}</span>
                  <span className="upgrade-shop__effect">{effect}</span>
                  {myTurn && (
                    <button
                      type="button"
                      className="upgrade-shop__buy"
                      disabled={disabled || blocker !== null}
                      title={blocker ?? undefined}
                      aria-label={`Buy ${label} for ${card.cost} energy${blocker ? ` (${blocker})` : ''}`}
                      onClick={() => onBuy(card)}
                    >
                      Buy
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
    </Panel>
  )
}
