import type { Locator, Page } from '@playwright/test'
import { expect, test } from './real-game-fixture.ts'
import { browse, createLobby, gameStatus, reconnect, robotIds, startTogether } from './browserClient.ts'

test('two players wait for owner Start, play a round, and leave for the lobby browser', async ({ browser, page, baseURL }) => {
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, reducedMotion: 'reduce' })
  const other = await context.newPage()
  try {
    await startTogether(page, other, 'bence', 'dane')
    expect(await robotIds(page)).toHaveLength(2)
    expect(await robotIds(other)).toEqual(await robotIds(page))
    for (const client of [page, other]) {
      const hand = client.getByRole('region', { name: 'Programming hand' }).getByRole('button')
      for (let index = 0; index < 5; index++) await hand.nth(index).click()
      await client.getByRole('button', { name: 'Done', exact: true }).click()
    }
    for (const client of [page, other]) {
      await expect(client.getByRole('button', { name: /remove from register/ })).toHaveCount(0, { timeout: 15000 })
      await expect(gameStatus(client)).toHaveText(/Choose one item|Waiting for .* to buy|Everyone has had a turn/)
    }
    // The next programming round starts only once every player has finished the upgrade phase.
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await expect(gameStatus(page)).toHaveText('Waiting for players…')
    await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeDisabled()
    await expect(other.getByRole('group', { name: /^bence,/ })).toHaveAttribute('aria-label', /\. Done\./)
    await expect(gameStatus(other)).toHaveText(/Choose one item|Waiting for .* to buy|Everyone has had a turn/)
    await other.getByRole('button', { name: 'Done', exact: true }).click()
    for (const client of [page, other]) {
      await expect(gameStatus(client)).toHaveText('Programming')
    }
    await other.getByRole('button', { name: 'Game options', exact: true }).click()
    await other.getByRole('button', { name: 'Leave game', exact: true }).click()
    await expect(other.getByRole('button', { name: 'Create lobby', exact: true })).toBeVisible()
    await expect.poll(() => robotIds(page)).toHaveLength(1)
    await expect(page.locator('.game-scrim')).toHaveCount(0)
    await createLobby(other)
    await other.getByRole('button', { name: 'Start', exact: true }).click()
    await expect.poll(() => robotIds(other)).toHaveLength(1)
    expect(await robotIds(other)).not.toEqual(await robotIds(page))
  } finally {
    await context.close()
  }
})

test('the owner keeps their seat and robot on reload and every client sees that robot in game', async ({ browser, page, baseURL }) => {
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true })
  const other = await context.newPage()
  try {
    await browse(page, 'bence')
    await createLobby(page)
    await browse(other, 'dane')
    await other.getByRole('list', { name: 'Lobbies' }).getByRole('button', { disabled: false }).first().click()
    await other.getByRole('button', { name: 'Join game', exact: true }).click()
    const ownerRobot = page.getByRole('group', { name: 'Choose a robot' }).getByRole('button', { name: 'Robot option 2' })
    await ownerRobot.click()
    const chosen = (await page.getByRole('heading', { level: 3 }).textContent())!.trim()
    await expect(other.getByRole('list', { name: 'Lobby seats' }).getByRole('img', { name: `${chosen} robot` })).toBeVisible()
    await page.reload()
    await expectRoster(page.getByRole('list', { name: 'Lobby seats' }), ['bence', 'dane'], 'bence', 'bence')
    await expect(ownerRobot).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Start', exact: true }).click()

    for (const client of [page, other]) {
      await expect(client.getByRole('main', { name: 'Game board' })).toBeVisible()
      await expect(client.locator('svg[data-robot-design-id="fork-clamp"]')).toHaveCount(8)
    }
  } finally {
    await context.close()
  }
})


async function expectRoster(roster: Locator, names: string[], owner: string, self: string) {
  const players = roster.locator('.waiting-lobby__seat:not(.waiting-lobby__seat--empty)')
  await expect(players.locator('.waiting-lobby__name')).toHaveText(names)
  await expect(roster.getByRole('listitem')).toHaveCount(6)
  await expect(roster.locator('.waiting-lobby__seat--empty')).toHaveCount(6 - names.length)
  await expect(players.filter({ has: roster.page().getByText(owner, { exact: true }) }).getByText('Owner', { exact: true })).toBeVisible()
  await expect(players.filter({ has: roster.page().getByText(self, { exact: true }) }).getByText('You', { exact: true })).toBeVisible()
}

for (const departure of ['leaves', 'disconnects'] as const) {
  test(`the roster updates and the next member becomes owner when the creator ${departure}`, async ({ browser, page, baseURL }) => {
    const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true })
    const other = await context.newPage()
    try {
      await browse(page, 'bence')
      await createLobby(page)
      const ownerRoster = page.getByRole('list', { name: 'Lobby seats' })
      await expectRoster(ownerRoster, ['bence'], 'bence', 'bence')
      await expect(page.getByText('1/6 seats filled', { exact: true })).toBeVisible()
      await browse(other, 'dane')
      await other.getByRole('list', { name: 'Lobbies' }).getByRole('button', { disabled: false }).first().click()
      await other.getByRole('button', { name: 'Join game', exact: true }).click()
      const otherRoster = other.getByRole('list', { name: 'Lobby seats' })
      await expectRoster(ownerRoster, ['bence', 'dane'], 'bence', 'bence')
      await expectRoster(otherRoster, ['bence', 'dane'], 'bence', 'dane')
      for (const client of [page, other]) await expect(client.getByText('2/6 seats filled', { exact: true })).toBeVisible()
      await expect(other.getByRole('button', { name: 'Start', exact: true })).toHaveCount(0)
      await other.getByRole('group', { name: 'Choose a robot' }).getByRole('button', { name: 'Robot option 2' }).click()
      const otherChoice = (await other.getByRole('heading', { level: 3 }).textContent())!.trim()
      await expect(ownerRoster.getByRole('img', { name: `${otherChoice} robot` })).toBeVisible()
      if (departure === 'leaves') await page.getByRole('button', { name: 'Leave lobby', exact: true }).click()
      else await page.close()
      await expect(other.getByText('1/6 seats filled', { exact: true })).toBeVisible({ timeout: departure === 'disconnects' ? 15_000 : undefined })
      await expectRoster(otherRoster, ['dane'], 'dane', 'dane')
      await expect(other.getByRole('button', { name: 'Start', exact: true })).toBeEnabled()
      await other.getByRole('button', { name: 'Start', exact: true }).click()
      await expect(other.getByRole('main', { name: 'Game board' })).toBeVisible()
    } finally {
      await context.close()
    }
  })
}

test('robot colours agree between clients and survive a departure followed by a reload', async ({ browser, page, baseURL }) => {
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true })
  const other = await context.newPage()
  const colours = (client: Page) => client.locator('[data-robot-id]').evaluateAll((elements) =>
    Object.fromEntries(elements.map((element) => [element.getAttribute('data-robot-id'),
      getComputedStyle(element).getPropertyValue('--robot-colour').trim()])))
  try {
    await startTogether(page, other, 'bence', 'dane')
    const initial = await colours(other)
    expect(new Set(Object.values(initial)).size).toBe(2)
    expect(await colours(page)).toEqual(initial)
    const swatch = other.getByRole('img', { name: 'Robot colour', exact: true })
    const swatchColour = await swatch.evaluate((el) => getComputedStyle(el).backgroundColor)
    await expect(swatch).toHaveCSS('background-color', swatchColour)
    await page.getByRole('button', { name: 'Game options', exact: true }).click()
    await page.getByRole('button', { name: 'Leave game', exact: true }).click()
    await expect.poll(() => robotIds(other)).toHaveLength(1)
    const remaining = await colours(other)
    for (const [robotId, colour] of Object.entries(remaining)) expect(colour).toBe(initial[robotId])
    await reconnect(other)
    expect(await colours(other)).toEqual(remaining)
    await expect(swatch).toHaveCSS('background-color', swatchColour)
  } finally {
    await context.close()
  }
})
