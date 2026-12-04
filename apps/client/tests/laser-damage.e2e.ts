import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { startTogether, gameStatus } from './browserClient.ts'
import { test, expect } from './real-game-fixture.ts'

test.use({ gameServiceArgs: [fileURLToPath(new URL('./laser-damage-server.mjs', import.meta.url))] })

async function program(page: Page, names: string[]) {
  const hand = page.getByRole('region', { name: 'Programming hand' })
  for (const name of names) {
    await hand.getByRole('button', { name, exact: true }).and(page.locator(':enabled')).first().click()
  }
  await page.getByRole('button', { name: 'Done', exact: true }).click()
}

test('two players move through board and robot laser hits and a blocked shot', async ({ browser, page: target, baseURL }) => {
  test.setTimeout(60_000)
  const other = await browser.newContext({ baseURL, ignoreHTTPSErrors: true })
  try {
    const shooter = await other.newPage()
    await startTogether(target, shooter, 'eirik', 'dane', 'Laser Demo')
    const damage = (page: Page) => page.getByRole('heading', { name: 'Damage', exact: true }).locator('..').locator('dd')
    await expect(damage(target)).toHaveText(['0', '0'])
    await program(target, ['Move 2', 'Move 3', 'Turn Right', 'Turn Left', 'Turn Left'])
    await program(shooter, ['Move 2', 'Turn Right', 'Turn Right', 'Turn Right', 'Turn Left'])

    await expect(gameStatus(target)).toHaveText('Executing')
    await expect(damage(target)).toHaveText(['0', '0'])

    // Register one: the target moves to (6,6), three cells west of the emitter
    // and two cells north of the shooter. The board fires first.
    const boardBeam = target.locator('[data-board-laser-source="board"][data-board-tile="9,6"]')
    const robotBeam = target.locator('[data-board-laser-source="robot"][data-board-tile="6,8"]')
    await expect(boardBeam).toHaveAttribute('data-board-laser-beam', 'ROBOT', { timeout: 8000 })
    await expect(boardBeam).toHaveAttribute('data-board-laser-cells', '3')
    expect(await damage(target).allTextContents()).toEqual(['0', '2'])
    await expect(robotBeam).toHaveAttribute('data-board-laser-beam', 'ROBOT')
    await expect(robotBeam).toHaveAttribute('data-board-laser-cells', '2')
    expect(await damage(target).allTextContents()).toEqual(['0', '3'])

    // Register two: Move 3 clears the firing lane. The beam reaches the wall.
    await expect(target.locator('[data-robot-id][data-board-tile="6,3"]').first()).toBeVisible()
    await expect(boardBeam).toHaveAttribute('data-board-laser-beam', 'WALL')
    expect(await damage(target).allTextContents()).toEqual(['0', '3'])
    for (const page of [target, shooter]) await expect(gameStatus(page)).toHaveText('Programming', { timeout: 25_000 })
    await expect(damage(target)).toHaveText(['0', '3'])
    await expect(damage(shooter)).toHaveText(['0', '0'])
  } finally {
    await other.close()
  }
})
