import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import UpgradeList, { upgradeNames } from './UpgradeList.tsx'

const recharge = { cardId: 'r1', upgrade: 'RECHARGE', kind: 'TEMPORARY', cost: 0 } as const
const hoverUnit = { cardId: 'h1', upgrade: 'HOVER_UNIT', kind: 'PERMANENT', cost: 1 } as const

describe('UpgradeList', () => {
  it('says None for a player without upgrades', () => {
    expect(renderToStaticMarkup(<UpgradeList upgrades={[]} />)).toContain('None')
  })

  it('offers a Use button only for temporary upgrades, and only with onUse', () => {
    const own = renderToStaticMarkup(<UpgradeList upgrades={[hoverUnit, recharge]} onUse={() => {}} />)
    expect(own).toContain('Hover Unit')
    expect(own).toContain('Recharge')
    expect(own.match(/<button/g)).toHaveLength(1)
    expect(own).toContain('aria-label="Use Recharge: Gain 3 energy"')

    const theirs = renderToStaticMarkup(<UpgradeList upgrades={[recharge]} />)
    expect(theirs).not.toContain('<button')
  })

  it('disables the Use button when upgrades cannot be used', () => {
    const markup = renderToStaticMarkup(<UpgradeList upgrades={[recharge]} onUse={() => {}} useDisabled />)
    expect(markup).toMatch(/<button[^>]*disabled/)
  })

  it('names upgrades for screen readers and the opponents list', () => {
    expect(upgradeNames([hoverUnit, recharge])).toBe('Hover Unit, Recharge')
    expect(upgradeNames([])).toBe('')
  })
})
