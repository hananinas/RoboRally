import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import UpgradeList, { upgradeNames } from './UpgradeList.tsx'

const recharge = { cardId: 'r1', upgrade: 'RECHARGE', kind: 'TEMPORARY', cost: 0 } as const
const hoverUnit = { cardId: 'h1', upgrade: 'HOVER_UNIT', kind: 'PERMANENT', cost: 1 } as const

describe('UpgradeList', () => {
  it('only shows populated rows, with three equipment slots per row', () => {
    expect(renderToStaticMarkup(<UpgradeList upgrades={[]} />)).toBe('')
    const markup = renderToStaticMarkup(<UpgradeList upgrades={[hoverUnit, recharge]} />)
    expect(markup).toContain('Installed')
    expect(markup).toContain('Single use')
    expect(markup).not.toContain('Routines in deck')
    expect(markup.match(/class="inventory__slot"/g)).toHaveLength(6)
  })

  it('combines duplicate routines without reserving empty slots', () => {
    const cards = ['a', 'b'].map(cardId => ({ cardId, upgrade: 'SPEED_ROUTINE', kind: 'ROUTINE', cost: 3 } as const))
    const markup = renderToStaticMarkup(<UpgradeList upgrades={cards} />)
    expect(markup).toContain('Routines in deck')
    expect(markup).toContain('×2')
    expect(markup.match(/class="inventory__slot"/g)).toHaveLength(1)
  })

  it('names upgrades for screen readers and the opponents list', () => {
    expect(upgradeNames([hoverUnit, recharge])).toBe('Hover Unit, Recharge')
    expect(upgradeNames([])).toBe('')
  })
})
