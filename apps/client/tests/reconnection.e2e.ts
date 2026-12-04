import { expect, test } from './real-game-fixture.ts'
import { browse, createLobby, gameStatus, login, robotIds, startTogether } from './browserClient.ts'

declare global {
  interface Window {
    setReactRenderingPaused: (paused: boolean) => void
  }
}

test('recovers the existing game after a temporary disconnect', async ({ browser, page, baseURL }) => {
  const contextB = await browser.newContext({ baseURL, ignoreHTTPSErrors: true })
  const pageB = await contextB.newPage()
  try {
    await startTogether(page, pageB, 'bence', 'dane')
    await expect.poll(() => robotIds(page)).toHaveLength(2)
    const hand = pageB.getByRole('region', { name: 'Programming hand' }).getByRole('button')
    const firstCard = hand.and(pageB.locator(':enabled')).first()
    const firstName = (await firstCard.textContent())?.trim() ?? ''
    await firstCard.click()
    const selected = pageB.getByRole('button', { name: `${firstName}, remove from register 1`, exact: true })
    await expect(selected).toBeEnabled()

    await page.context().setOffline(true)
    await expect(gameStatus(page)).toHaveText('Not connected')
    await expect(gameStatus(pageB)).toHaveText('Game paused · Waiting for bence')
    const overlay = pageB.locator('.disconnect-overlay')
    await expect(overlay).toBeVisible()
    await expect(overlay.getByRole('heading')).toHaveText('bence has disconnected')
    await expect(overlay.getByRole('status')).toBeVisible()
    await expect(overlay).toHaveCSS('backdrop-filter', /blur\(/)
    await expect(overlay.getByRole('button', { name: 'Leave game', exact: true })).toBeEnabled()
    await expect(selected).toBeDisabled()
    for (const card of await pageB.getByRole('region', { name: 'Programming hand' }).getByRole('button').all()) {
      await expect(card).toBeDisabled()
    }

    await expect.poll(() => robotIds(pageB)).toHaveLength(2)

    await page.context().setOffline(false)
    await expect(gameStatus(page)).toHaveText('Programming', { timeout: 10000 })
    await expect(gameStatus(pageB)).toHaveText('Programming')
    await expect(overlay).toHaveCount(0)
    await expect(page.locator('.disconnect-overlay')).toHaveCount(0)
    await expect(selected).toBeEnabled()
    await expect(hand.and(pageB.locator(':enabled')).first()).toBeEnabled()

    await expect.poll(() => robotIds(page), { timeout: 10000 }).toHaveLength(2)
  } finally {
    await contextB.close()
  }
})

test('lets a voter vote again when disconnect and reconnect render together', async ({ browser, page: voter, baseURL }) => {
  const [targetContext, witnessContext] = await Promise.all(
    [0, 1].map(() => browser.newContext({ baseURL, ignoreHTTPSErrors: true })),
  )
  try {
    const target = await targetContext.newPage()
    const witness = await witnessContext.newPage()
    await voter.addInitScript(() => {
      // Hold React's scheduled work while network events continue to reach the client.
      const NativeMessageChannel = window.MessageChannel
      const deferred: (() => void)[] = []
      let paused = false
      window.MessageChannel = class extends NativeMessageChannel {
        constructor() {
          super()
          const postMessage = this.port2.postMessage.bind(this.port2)
          this.port2.postMessage = (message: unknown) => {
            if (paused) deferred.push(() => postMessage(message))
            else postMessage(message)
          }
        }
      }
      window.setReactRenderingPaused = (value) => {
        paused = value
        if (!paused) for (const post of deferred.splice(0)) post()
      }
    })

    await browse(target, 'bence')
    await createLobby(target)
    for (const [client, name] of [[voter, 'dane'], [witness, 'abid']] as const) {
      await browse(client, name)
      await client.getByRole('list', { name: 'Lobbies' }).getByRole('button', { disabled: false }).first().click()
      await client.getByRole('button', { name: 'Join game', exact: true }).click()
      await expect(client.getByText('Waiting for the owner to start.', { exact: true })).toBeVisible()
    }
    await target.getByRole('button', { name: 'Start', exact: true }).click()
    for (const client of [target, voter, witness]) await expect.poll(() => robotIds(client)).toHaveLength(3)

    await targetContext.setOffline(true)
    const vote = voter.getByRole('button', { name: 'Vote to kick bence', exact: true })
    const voted = voter.getByRole('button', { name: 'Voted', exact: true })
    await vote.click()
    await expect(voted).toBeDisabled()
    await expect(witness.getByText('bence · 1 of 2 votes needed')).toBeVisible()

    await voter.evaluate(() => window.setReactRenderingPaused(true))
    await voter.context().setOffline(true)
    await expect(witness.getByText('bence · 0 of 1 vote needed')).toBeVisible()
    await voter.context().setOffline(false)
    await expect(witness.getByText('bence · 0 of 2 votes needed')).toBeVisible()
    await expect(voted).toBeDisabled()
    await voter.evaluate(() => window.setReactRenderingPaused(false))

    await expect(voter.getByText('bence · 0 of 2 votes needed')).toBeVisible()
    await expect(vote).toBeEnabled()
    await vote.click()
    await expect(witness.getByText('bence · 1 of 2 votes needed')).toBeVisible()
  } finally {
    await Promise.all([targetContext.close(), witnessContext.close()])
  }
})

test('rejects a stale recovered connection once a second login has taken over the membership', async ({ browser, page: stalePage, baseURL }) => {
  const witnessContext = await browser.newContext({ baseURL, ignoreHTTPSErrors: true })
  const newContext = await browser.newContext({ baseURL, ignoreHTTPSErrors: true })
  const witnessPage = await witnessContext.newPage()
  const newPage = await newContext.newPage()
  try {
    await startTogether(stalePage, witnessPage, 'bence', 'dane')

    await stalePage.context().setOffline(true)
    await expect(gameStatus(witnessPage)).toContainText('paused')

    await login(newPage, 'bence')

    await stalePage.context().setOffline(false)
    await expect.poll(() => stalePage.getByRole('alert').textContent(), { timeout: 10000 })
      .toContain('already participating from another connection')
    await expect(gameStatus(stalePage)).toHaveText('Not connected')

    await expect(gameStatus(newPage)).toHaveText('Programming')
  } finally {
    await witnessContext.close()
    await newContext.close()
  }
})

test('leaves a paused game through the disconnect overlay and returns to lobby selection', async ({ browser, page, baseURL }) => {
  const otherContext = await browser.newContext({ baseURL, ignoreHTTPSErrors: true })
  const other = await otherContext.newPage()
  try {
    await startTogether(page, other, 'bence', 'dane')
    await expect.poll(() => robotIds(page)).toHaveLength(2)

    await otherContext.setOffline(true)
    await expect(gameStatus(page)).toHaveText('Game paused · Waiting for dane')
    const overlay = page.locator('.disconnect-overlay')
    await expect(overlay).toBeVisible()
    await expect(overlay.getByRole('heading')).toHaveText('dane has disconnected',)
    await overlay.getByRole('button', { name: 'Leave game', exact: true }).click()

    await expect(page.getByRole('list', { name: 'Lobbies' })).toBeVisible()
    await page.getByRole('button', { name: 'Game options', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Game options' }).locator('.game-menu__heading')).toHaveText('👤bence')
    await page.getByRole('button', { name: 'Game options', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Programming hand' })).toHaveCount(0)
    await expect(overlay).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Join game', exact: true })).toBeDisabled()
  } finally {
    await otherContext.close()
  }
})

test('a disconnected waiting owner returns to browsing while the remaining member becomes owner', async ({ browser, page, baseURL }) => {
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true })
  const other = await context.newPage()
  try {
    for (const [client, username] of [[page, 'bence'], [other, 'dane']] as const) {
      await browse(client, username)
      if (client === page) await createLobby(client)
      else {
        await client.getByRole('list', { name: 'Lobbies' }).getByRole('button', { disabled: false }).first().click()
        await client.getByRole('button', { name: 'Join game', exact: true }).click()
      }
    }
    await expect(other.getByText('Waiting for the owner to start.', { exact: true })).toBeVisible()
    await page.context().setOffline(true)
    await expect(other.getByRole('button', { name: 'Start', exact: true })).toBeEnabled({ timeout: 15_000 })
    await page.context().setOffline(false)
    await expect(page.getByRole('button', { name: 'Create lobby', exact: true })).toBeVisible({ timeout: 10000 })
    await expect(page.getByRole('main', { name: 'Game board' })).toHaveCount(0)
    await page.getByRole('list', { name: 'Lobbies' }).getByRole('button', { disabled: false }).first().click()
    await page.getByRole('button', { name: 'Join game', exact: true }).click()
    await expect(page.getByText('Waiting for the owner to start.', { exact: true })).toBeVisible()
  } finally {
    await context.close()
  }
})
