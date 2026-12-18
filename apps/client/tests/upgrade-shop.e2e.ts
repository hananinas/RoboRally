import { PLAYER_ID } from './game-fixture-data.ts'
import { createLobby } from './browserClient.ts'
import { expect, test } from './game-fixture.ts'

test('buys a routine, finishes shopping and uses the last single-use item', async ({ game, page }) => {
  const recharge = { cardId: 'r', upgrade: 'RECHARGE', kind: 'TEMPORARY', cost: 0 } as const
  const offers = [
    { ...recharge, cardId: 'free' },
    { cardId: 'hover', upgrade: 'HOVER_UNIT', kind: 'PERMANENT', cost: 1 },
    { cardId: 'firewall', upgrade: 'FIREWALL', kind: 'PERMANENT', cost: 3 },
    { cardId: 'memory', upgrade: 'MEMORY_STICK', kind: 'PERMANENT', cost: 3 },
    { cardId: 'laser', upgrade: 'DOUBLE_BARREL_LASER', kind: 'PERMANENT', cost: 2 },
    { ...recharge, cardId: 'another' },
  ] as const
  const state = game.initial.state
  await game.control({
    type: 'joined-state', programSubmitted: false, hand: game.initial.cards,
    state: {
      ...state, phase: 'UPGRADE',
      players: [{ ...state.players[0], energy: 5, upgrades: [recharge] }],
      upgradeShop: { buyerId: PLAYER_ID, cards: [
        ...offers, { cardId: 's', upgrade: 'SPEED_ROUTINE', kind: 'ROUTINE', cost: 3 },
      ] },
    },
  })
  await page.goto('/')
  await createLobby(page)
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const shop = page.getByRole('region', { name: 'Upgrade shop' })
  await expect(shop.getByRole('tab')).toHaveCount(2)
  const timer = shop.getByRole('timer', { name: 'Upgrade time remaining' })
  await expect(timer).toHaveCount(0)
  await game.control({ type: 'timer', timer: { status: 'RUNNING', deadline: Date.now() + 30_000 } })
  await expect(timer).toHaveText(/^(30|29)s$/)
  await shop.getByRole('button', { name: /Double Barrel Laser/ }).click()
  await expect(shop.getByText(/Deal 1 extra/)).toBeVisible()
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    const sizes = await shop.locator('.program-card').evaluateAll(cards =>
      cards.map(card => {
        const { width, height } = card.getBoundingClientRect()
        return { width, height }
      }))
    expect(sizes).toHaveLength(5)
    for (const { width, height } of sizes) {
      expect(width).toBeCloseTo(sizes[0].width)
      expect(height).toBeCloseTo(sizes[0].height)
      expect(width / height).toBeCloseTo(11 / 14)
    }
  }
  await shop.getByRole('button', { name: 'Next offers' }).click()
  await expect(shop.getByText('6–6 of 6')).toBeVisible()
  await shop.getByRole('tab', { name: /Routine cards/ }).click()
  await shop.getByRole('button', { name: /Buy for/ }).click()
  await expect(shop.getByText(/Added to deck/)).toBeVisible()
  await expect(shop.getByText(/3 energy spent · 2 left/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Routines in deck' })).toBeVisible()
  await shop.getByRole('button', { name: 'Done' }).click()
  await expect(shop).toHaveCount(0)
  await page.getByRole('button', { name: 'Recharge', exact: true }).click()
  await page.getByRole('button', { name: 'Use Recharge' }).click()
  await expect(page.getByRole('heading', { name: 'Single use' })).toHaveCount(0)
})
