import { MAX_UPGRADES_PER_KIND, type PlayerId, type UpgradeCard, type UpgradeShop } from '@robo-rally/game-events'
import { useState } from 'react'
import UpgradeIcon from './UpgradeIcon.tsx'
import './UpgradeShopPanel.css'
import EnergyCount from '../players/EnergyCount.tsx'
import { upgradePresentation } from './UpgradeList.tsx'

// Why the player cannot buy this card, or null when they can. The server checks the same rules.
export function purchaseBlocker(card: UpgradeCard, energy: number, owned: readonly UpgradeCard[]): string | null {
  if (card.kind === 'PERMANENT' && owned.some(({ upgrade }) => upgrade === card.upgrade)) return 'Already installed'
  if (card.kind !== 'ROUTINE' && owned.filter(({ kind }) => kind === card.kind).length >= MAX_UPGRADES_PER_KIND) {
    return card.kind === 'PERMANENT' ? 'Permanent slots full' : 'Temporary slots full'
  }
  if (card.cost > energy) return 'Not enough energy'
  return null
}

type Props = {
  shop: UpgradeShop | null
  status: string
  error: string | null
  onDone: () => void
  playerId: PlayerId | null
  energy: number
  owned: readonly UpgradeCard[]
  buyerName: string
  disabled: boolean
  onBuy: (card: UpgradeCard) => void
}

const tabs = ['Robot upgrades', 'Routine cards'] as const
const kinds = { PERMANENT: 'Stays installed', TEMPORARY: 'Use once', ROUTINE: 'Added to your deck' }
const acquired = { PERMANENT: 'Installed', TEMPORARY: 'Ready to use', ROUTINE: 'Added to deck' }
const pageSize = 5

export default function UpgradeShopPanel({
  shop, playerId, energy, owned, buyerName, disabled, status, error, onBuy, onDone,
}: Props) {
  const cards = shop?.cards ?? []
  const groups = [cards.filter(c => c.kind !== 'ROUTINE'), cards.filter(c => c.kind === 'ROUTINE')]
  const [tab, setTab] = useState<number>()
  const [picks, setPicks] = useState<Record<number, string>>({})
  const [requested, setRequested] = useState<string>()
  const purchased = owned.find(card => card.cardId === requested)
  const current = tab ?? (groups[0].length || !groups[1].length ? 0 : 1)
  const items = groups[current]
  const selected = items.find(card => card.cardId === picks[current]) ?? items[0]
  const start = selected ? Math.floor(items.indexOf(selected) / pageSize) * pageSize : 0
  const select = (card: UpgradeCard) => setPicks({ ...picks, [current]: card.cardId })
  const myTurn = !!playerId && shop?.buyerId === playerId
  const reason = selected && purchaseBlocker(selected, energy, owned)
  const active = purchased ?? selected
  const prompt = purchased ? 'One purchase per round. Press Done to continue.'
    : myTurn ? 'Choose one item or press Done to pass.'
    : shop?.buyerId ? `Waiting for ${buyerName} to buy` : 'Everyone has had a turn'

  return (
    <section className="interaction-console hud-panel-surface upgrade-shop" aria-label="Upgrade shop">
      <div className="interaction-console__controls">
        <div className="balance"><EnergyCount energy={energy} /><span>Energy</span></div>
        <h2 className="register-panel__heading">Upgrade shop
          <small role="status">{disabled || !shop ? status : prompt}</small>
        </h2>
        <button type="button" className="register-panel__done" disabled={disabled} onClick={onDone}>Done</button>
      </div>
      <div className="interaction-console__body stock">
        {!purchased && <>
          <div className="groups" role="tablist" aria-label="Shop categories">
            {tabs.map((name, i) => (
              <button key={name} type="button" role="tab" id={`shop-tab-${i}`} aria-controls={`shop-panel-${i}`}
                aria-selected={current === i} tabIndex={current === i ? 0 : -1} onClick={() => setTab(i)}
                onKeyDown={event => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
                  event.preventDefault()
                  const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - i
                  setTab(next)
                  document.getElementById(`shop-tab-${next}`)?.focus()
                }}>
                {name} <b>{groups[i].length}</b>
              </button>
            ))}
          </div>
          <div className="offers">
            {tabs.map((name, i) => (
              <section key={name} id={`shop-panel-${i}`} role="tabpanel" aria-labelledby={`shop-tab-${i}`} hidden={current !== i}>
                {current === i && <>
                  {!items.length && <p className="sold-out">{cards.length ? `No ${name.toLowerCase()} available.` : 'The shop is empty.'}</p>}
                  <div className="shelf">
                    {items.slice(start, start + pageSize).map(card => {
                      const { label } = upgradePresentation[card.upgrade]
                      return (
                        <button key={card.cardId} type="button" className="offer" data-card-kind={card.kind.toLowerCase()}
                          aria-pressed={selected === card} aria-label={`${label}, ${card.cost} energy`} onClick={() => select(card)}>
                          <span className="program-card program-card--hand">
                            <UpgradeIcon upgrade={card.upgrade} />
                            <span className="program-card__label">{label}</span>
                          </span>
                          <span className="price" data-short={card.cost > energy}>{card.cost ? <EnergyCount energy={card.cost} /> : 'Free'}</span>
                        </button>
                      )
                    })}
                  </div>
                  {items.length > pageSize && (
                    <nav className="pages" aria-label="Browse offers">
                      <button type="button" aria-label="Previous offers" disabled={!start} onClick={() => select(items[start - pageSize])}>‹</button>
                      <span aria-live="polite">{start + 1}–{Math.min(items.length, start + pageSize)} of {items.length}</span>
                      <button type="button" aria-label="Next offers" disabled={start + pageSize >= items.length} onClick={() => select(items[start + pageSize])}>›</button>
                    </nav>
                  )}
                </>}
              </section>
            ))}
          </div>
        </>}
        {active && <div className="inspect" aria-live="polite">
          <div>
            <strong>{upgradePresentation[active.upgrade].label}</strong>
            {!purchased && <span className={active.kind}>{kinds[active.kind]}</span>}
            <p>{purchased ? `${active.cost} energy spent · ${energy} left` : upgradePresentation[active.upgrade].effect}</p>
          </div>
          {!purchased && myTurn && <button className="purchase" type="button" disabled={disabled || !!reason}
            onClick={() => { setRequested(selected.cardId); onBuy(selected) }}>
            {reason ?? (selected.cost ? 'Buy for' : 'Take for free')}
            {!reason && selected.cost > 0 && <EnergyCount energy={selected.cost} />}
          </button>}
          {purchased && <b className="acquired">✓ {acquired[active.kind]}</b>}
        </div>}
        {error && <p role="alert">{error}</p>}
      </div>
    </section>
  )
}
