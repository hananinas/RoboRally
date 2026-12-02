import { expect, openGame, test } from './game-fixture.ts'

test.beforeEach(async ({ page }) => {
  await openGame(page)
})

test('toggles game options with a leave action', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Game options', exact: true })
  const options = page.getByRole('region', { name: 'Game options' })

  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(options).toBeHidden()
  await trigger.click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(options).toBeVisible()
  await expect(options.locator('.game-menu__heading')).toContainText('Player 1')
  await expect(options.getByRole('button', {
    name: 'Leave game',
  })).toBeEnabled()

  await trigger.click()
  await expect(options).toBeHidden()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
})

test('supports Enter, Space, and Escape without losing trigger focus', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Game options', exact: true })
  const options = page.getByRole('region', { name: 'Game options' })

  await page.keyboard.press('Tab')
  await expect(trigger).toBeFocused()
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key)
    await expect(options).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(options).toBeHidden()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(trigger).toBeFocused()
  }
})

test('dismisses on an outside click without blocking game controls', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Game options', exact: true })
  const options = page.getByRole('region', { name: 'Game options' })

  await trigger.click()
  await page.getByRole('main', { name: 'Game board' }).click({ position: { x: 24, y: 300 } })
  await expect(options).toBeHidden()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')

  await page.getByRole('button', { name: 'Collapse player details' }).click()
  await expect(page.getByRole('button', { name: 'Expand player details' })).toBeVisible()

  await trigger.click()
  await expect(options).toBeVisible()
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 320, height: 568 },
  { width: 568, height: 320 },
]) {
  test(`anchors game options to the top-right corner at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    const trigger = page.getByRole('button', { name: 'Game options', exact: true })
    const options = page.getByRole('region', { name: 'Game options' })

    await expect(trigger).toBeVisible()
    const triggerBox = await trigger.boundingBox()
    if (!triggerBox) throw new Error('Control positions are unavailable')
    expect(triggerBox.width).toBeGreaterThanOrEqual(44)
    expect(triggerBox.height).toBeGreaterThanOrEqual(44)
    expect(triggerBox.x + triggerBox.width).toBeLessThanOrEqual(viewport.width)
    expect(viewport.width - (triggerBox.x + triggerBox.width)).toBeLessThan(40)
    expect(triggerBox.y).toBeLessThan(40)
    await trigger.click()
    await expect(options).toBeVisible()
    const optionsBox = await options.boundingBox()
    if (!optionsBox) throw new Error('Popover position is unavailable')
    expect(Math.abs(optionsBox.x + optionsBox.width - triggerBox.x - triggerBox.width)).toBeLessThan(1)
    expect(optionsBox.y).toBeGreaterThanOrEqual(triggerBox.y + triggerBox.height)
    expect(optionsBox.x).toBeGreaterThanOrEqual(0)
    expect(optionsBox.x + optionsBox.width).toBeLessThanOrEqual(viewport.width)
  })
}

test('keeps an open popover on screen after resizing', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Game options', exact: true })
  const options = page.getByRole('region', { name: 'Game options' })

  await trigger.click()
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 568, height: 320 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport)
    await expect(trigger).toBeInViewport({ ratio: 1 })
    await expect(options).toBeVisible()
    const optionsBox = await options.boundingBox()
    if (!optionsBox) throw new Error('Popover position is unavailable')
    expect(optionsBox.x).toBeGreaterThanOrEqual(0)
    expect(optionsBox.x + optionsBox.width).toBeLessThanOrEqual(viewport.width)
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  }
})

test('includes the leave action without trapping keyboard focus', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Game options', exact: true })
  const options = page.getByRole('region', { name: 'Game options' })
  const profile = options.getByRole('button', { name: 'Profile' })
  const settings = options.getByRole('button', { name: 'Settings', exact: true })
  const logout = options.getByRole('button', { name: 'Log out' })
  const leave = options.getByRole('button', { name: 'Leave game' })
  const keybindings = options.locator('summary')

  await page.keyboard.press('Tab')
  await expect(trigger).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(options).toBeVisible()

  // Cards moving under the pointer must not take focus from the open menu.
  await page.getByRole('region', { name: 'Programming hand' }).getByRole('button').nth(2).hover()
  await expect(trigger).toBeFocused()

  for (const control of [profile, settings, keybindings, leave, logout]) {
    await page.keyboard.press('Tab')
    await expect(control).toBeFocused()
  }

  for (const control of [leave, keybindings, settings, profile, trigger]) {
    await page.keyboard.press('Shift+Tab')
    await expect(control).toBeFocused()
  }

  await page.keyboard.press('Escape')
  await expect(options).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('preserves the program and allows card selection when dismissing the menu', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Game options', exact: true })
  const options = page.getByRole('region', { name: 'Game options' })
  const handCards = page.getByRole('region', { name: 'Programming hand' }).getByRole('button')
  const controls = page.getByRole('complementary', { name: 'Game controls' })
  const registerCards = controls.getByRole('button', { name: /remove from register/ })

  await handCards.nth(0).click()
  await expect(registerCards).toHaveCount(1)
  await trigger.click()
  await expect(options).toBeVisible()
  await expect(registerCards).toHaveCount(1)
  await expect(handCards).toHaveCount(8)

  await handCards.first().click()
  await expect(options).toBeHidden()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(registerCards).toHaveCount(2)
  await expect(controls.getByRole('button', { name: 'Move 1, remove from register 1', exact: true })).toBeVisible()
  await expect(controls.getByRole('button', { name: 'Move 2, remove from register 2', exact: true })).toBeVisible()
  await expect(controls.getByRole('button', { name: 'Done', exact: true })).toBeDisabled()

  await trigger.click()
  await page.keyboard.press('Escape')
  await expect(options).toBeHidden()
  await expect(registerCards).toHaveCount(2)
})

test.describe('touch interaction', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } })

  test('opens by tapping and dismisses by tapping outside', async ({ page }) => {
    const trigger = page.getByRole('button', { name: 'Game options', exact: true })
    const options = page.getByRole('region', { name: 'Game options' })

    await trigger.tap()
    await expect(options).toBeVisible()
    await expect(options.getByRole('button', { name: 'Leave game' })).toBeEnabled()

    await page.getByRole('main', { name: 'Game board' }).tap({ position: { x: 24, y: 300 } })
    await expect(options).toBeHidden()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')

    await trigger.tap()
    await expect(options).toBeVisible()
    await trigger.tap()
    await expect(options).toBeHidden()
  })
})

test('expands and collapses keybindings', async ({ page }) => {
  await page.getByRole('button', {
    name: 'Game options',
    exact: true,
  }).click()

  const options = page.getByRole('region', { name: 'Game options' })
  const summary = options.locator('summary')
  const bindings = options.locator('.game-menu__keybinds')

  await expect(bindings).toBeHidden()

  await summary.click()
  await expect(bindings).toBeVisible()

    await summary.click()
  await expect(bindings).toBeHidden()
})
