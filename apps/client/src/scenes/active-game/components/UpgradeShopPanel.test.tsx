import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import UpgradeShopPanel, { purchaseBlocker } from './UpgradeShopPanel.tsx'

const recharge = { cardId: 'r1', upgrade: 'RECHARGE', kind: 'TEMPORARY', cost: 0 } as const
const hoverUnit = { cardId: 'h1', upgrade: 'HOVER_UNIT', kind: 'PERMANENT', cost: 1 } as const
const props = { playerId: 'me', energy: 0, owned: [], buyerName: 'Ada', disabled: false, onBuy: () => {} }

describe('UpgradeShopPanel', () => {
  it('lists every card with its cost, kind and effect', () => {
    const markup = renderToStaticMarkup(<UpgradeShopPanel {...props} shop={{ cards: [hoverUnit, recharge], buyerId: 'ada' }} />)

    expect(markup).toContain('Hover Unit')
    expect(markup).toContain('Pass over pits')
    expect(markup).toContain('aria-label="Costs 1 energy"')
    expect(markup).toContain('Temporary')
    expect(markup).toContain('Waiting for Ada to buy')
    expect(markup).not.toContain('<button')
  })

  it('offers Buy on your turn, disabled for cards you cannot afford', () => {
    const markup = renderToStaticMarkup(<UpgradeShopPanel {...props} shop={{ cards: [hoverUnit, recharge], buyerId: 'me' }} />)

    expect(markup).toContain('Your turn: buy one upgrade or pass')
    expect(markup).toMatch(/<button[^>]*disabled[^>]*aria-label="Buy Hover Unit for 1 energy \(Not enough energy\)"/)
    expect(markup).toMatch(/<button(?![^>]*disabled)[^>]*aria-label="Buy Recharge for 0 energy"/)
  })

  it('shows Pass only on your turn and when passing is possible', () => {
    const shop = { cards: [recharge], buyerId: 'me' }
    expect(renderToStaticMarkup(<UpgradeShopPanel {...props} shop={shop} onPass={() => {}} />)).toContain('>Pass</button>')
    expect(renderToStaticMarkup(<UpgradeShopPanel {...props} shop={shop} />)).not.toContain('>Pass</button>')
  })

  it('says when everyone has had a turn, and when the shop is empty', () => {
    const markup = renderToStaticMarkup(<UpgradeShopPanel {...props} shop={{ cards: [], buyerId: null }} />)
    expect(markup).toContain('Everyone has had a turn')
    expect(markup).toContain('The shop is empty.')
  })
})

describe('purchaseBlocker', () => {
  it('matches the server rules: no duplicate permanents, three per kind, enough energy', () => {
    expect(purchaseBlocker(hoverUnit, 1, [])).toBeNull()
    expect(purchaseBlocker(hoverUnit, 0, [])).toBe('Not enough energy')
    expect(purchaseBlocker(hoverUnit, 5, [{ ...hoverUnit, cardId: 'h0' }])).toBe('Already installed')
    const threeRecharges = ['a', 'b', 'c'].map((cardId) => ({ ...recharge, cardId }))
    expect(purchaseBlocker(recharge, 5, threeRecharges)).toBe('Temporary slots full')
    expect(purchaseBlocker(hoverUnit, 5, threeRecharges)).toBeNull()
  })
})
