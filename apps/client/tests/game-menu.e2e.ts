import { expect, openGame, test } from './game-fixture.ts'
import { createLobby } from './browserClient.ts'

test.describe('in-game menu', () => {
  test.beforeEach(async ({ page }) => {
    await openGame(page)
  })

test('toggles game options with a leave action', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Game options', exact: true })
  const options = page.getByRole('region', { name: 'Game options' })

  await expect(trigger).toHaveText('Player 1')
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(options).toBeHidden()
  await trigger.click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(options).toBeVisible()
  await expect(options.locator('.game-menu__heading')).toHaveCount(0)
  await expect(options.getByText('Player 1', { exact: true })).toHaveCount(0)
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
  test(`anchors game options to the top-right at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    const trigger = page.getByRole('button', { name: 'Game options', exact: true })
    const options = page.getByRole('region', { name: 'Game options' })
    const triggerBox = await trigger.boundingBox()
    if (!triggerBox) throw new Error('Control position is unavailable')
    expect(triggerBox.width).toBeGreaterThanOrEqual(44)
    expect(triggerBox.height).toBeGreaterThanOrEqual(44)
    expect(viewport.width - triggerBox.x - triggerBox.width).toBeLessThan(40)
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
  const settings = options.getByRole('button', { name: 'Account settings' })
  const logout = options.getByRole('button', { name: 'Log out' })
  const leave = options.getByRole('button', { name: 'Leave game' })
  const adjourn = options.getByRole('button', { name: 'Adjourn game' })
  const keybindings = options.locator('summary')

  await page.keyboard.press('Tab')
  await expect(trigger).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(options).toBeVisible()

  // Cards moving under the pointer must not take focus from the open menu.
  await page.getByRole('region', { name: 'Programming hand' }).getByRole('button').nth(2).hover()
  await expect(trigger).toBeFocused()

  for (const control of [settings, keybindings, leave, adjourn, logout]) {
    await page.keyboard.press('Tab')
    await expect(control).toBeFocused()
  }

  for (const control of [adjourn, leave, keybindings, settings, trigger]) {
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

test('leaves the game from the menu', async ({ page }) => {
  await page.getByRole('button', { name: 'Game options', exact: true }).click()
  await page.getByRole('region', { name: 'Game options' }).getByRole('button', { name: 'Leave game' }).click()
  await expect(page.getByRole('button', { name: 'Create lobby', exact: true })).toBeVisible()
})
})

test('shows a long signed-in name next to the menu button on a narrow screen', async ({ page, game }) => {
  const username = 'A very long signed-in player name for the lobby'
  await page.setViewportSize({ width: 320, height: 568 })
  await page.setExtraHTTPHeaders({ 'x-fixture-id': game.initial.id, 'x-fixture-user': username })
  await page.goto('/')
  const trigger = page.getByRole('button', { name: 'Game options', exact: true })
  await expect(trigger).toBeInViewport({ ratio: 1 })
  await expect(trigger).toHaveText(username)
  const triggerBox = await trigger.boundingBox()
  if (!triggerBox) throw new Error('Menu button position is unavailable')
  expect(triggerBox.x).toBeGreaterThanOrEqual(0)
  expect(triggerBox.x + triggerBox.width).toBeLessThanOrEqual(320)
  await trigger.click()
  await expect(page.getByRole('region', { name: 'Game options' }).getByText(username, { exact: true })).toHaveCount(0)
})

test('keeps lobby menu options dark and readable', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Game options', exact: true }).click()
  const options = page.getByRole('region', { name: 'Game options' })
  for (const option of [options.getByRole('button', { name: 'Account settings' }), options.locator('summary'), options.getByRole('button', { name: 'Log out' })]) {
    const { background, contrast } = await option.evaluate((element) => {
      const style = getComputedStyle(element)
      const luminance = (color: string) => {
        const channels = color.match(/\d+/g)
        if (!channels || channels.length < 3) throw new Error(`Unsupported color: ${color}`)
        const [red, green, blue] = channels.slice(0, 3).map((channel) => {
          const value = Number(channel) / 255
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * red + 0.7152 * green + 0.0722 * blue
      }
      const background = luminance(style.backgroundColor)
      const foreground = luminance(style.color)
      return { background, contrast: (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05) }
    })
    expect(background).toBeLessThan(0.1)
    expect(contrast).toBeGreaterThanOrEqual(4.5)
  }
})

for (const view of ['lobby', 'waiting lobby', 'game'] as const) {
  for (const [action, destination] of [['Account settings', '/auth/settings'], ['Log out', '/auth/logout']] as const) {
    test(`${view} menu keeps the username on its button and ${action} opens ${destination}`, async ({ page, game }) => {
      await page.setExtraHTTPHeaders({ 'x-fixture-id': game.initial.id, 'x-fixture-user': 'Menu Test User' })
      await page.route(`**${destination}`, (route) => route.fulfill({ status: 200, body: destination }))
      await page.goto('/')
      await expect(page.getByRole('button', { name: 'Create lobby', exact: true })).toBeEnabled()
      if (view !== 'lobby') {
        await createLobby(page)
        if (view === 'game') {
          await page.getByRole('button', { name: 'Start', exact: true }).click()
          await expect(page.getByRole('main', { name: 'Game board' })).toBeVisible()
        }
      }

      const trigger = page.getByRole('button', { name: 'Game options', exact: true })
      const options = page.getByRole('region', { name: 'Game options' })
      const triggerBox = await trigger.boundingBox()
      if (!triggerBox) throw new Error('Control position is unavailable')
      expect(page.viewportSize()!.width - triggerBox.x - triggerBox.width).toBeLessThan(40)
      expect(triggerBox.y).toBeLessThan(40)
      await expect(trigger).toHaveText('Menu Test User')
      await trigger.click()
      await expect(options.getByText('Menu Test User', { exact: true })).toHaveCount(0)
      await expect(options.getByRole('button', { name: 'Profile', exact: true })).toHaveCount(0)
      await expect(options.getByRole('button', { name: 'Settings', exact: true })).toHaveCount(0)
      await expect(options.getByRole('button', { name: 'Leave game' })).toHaveCount(view === 'game' ? 1 : 0)
      const hotkeys = options.locator('summary')
      await expect(hotkeys).toContainText(view === 'game' ? 'Hotkeys' : 'Hotkeys (gameplay only)')
      await hotkeys.click()
      await expect(options.getByText('Move the highlight to the previous / next card')).toBeVisible()
      await hotkeys.click()
      await expect(options.getByText('Move the highlight to the previous / next card')).toBeHidden()
      await options.getByRole('button', { name: action, exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`${destination}$`))
    })
  }
}
