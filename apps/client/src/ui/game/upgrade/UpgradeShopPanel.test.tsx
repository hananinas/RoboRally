import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import UpgradeShopPanel, { purchaseBlocker } from './UpgradeShopPanel.tsx'

const recharge = { cardId: 'r1', upgrade: 'RECHARGE', kind: 'TEMPORARY', cost: 0 } as const
const hoverUnit = { cardId: 'h1', upgrade: 'HOVER_UNIT', kind: 'PERMANENT', cost: 1 } as const
const props = { status: '', error: null, onDone: () => {}, playerId: 'me', energy: 0, owned: [], buyerName: 'Ada', disabled: false, onBuy: () => {} }

describe('UpgradeShopPanel', () => {
  it('allows browsing both tabs while waiting for the buyer', () => {
    const markup = renderToStaticMarkup(<UpgradeShopPanel {...props} shop={{ cards: [hoverUnit, recharge], buyerId: 'ada' }} />)

    expect(markup).toContain('Hover Unit, 1 energy')
    expect(markup).toContain('Recharge, 0 energy')
    expect(markup).toContain('Cross pits safely')
    expect(markup.match(/role="tab"/g)).toHaveLength(2)
    expect(markup).toContain('Waiting for Ada to buy')
    expect(markup).not.toContain('class="purchase"')
  })

  it('disables buying when you cannot afford the selected item', () => {
    const markup = renderToStaticMarkup(<UpgradeShopPanel {...props} shop={{ cards: [hoverUnit, recharge], buyerId: 'me' }} />)
    expect(markup).toMatch(/<button class="purchase"[^>]*disabled[^>]*>Not enough energy/)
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
