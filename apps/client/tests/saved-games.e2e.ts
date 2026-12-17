import { expect, openGame, test } from './game-fixture.ts'
import { GAME_ID, OTHER_PLAYER_ID, PLAYER_ID } from './game-fixture-data.ts'

const saved = { gameId: GAME_ID, mapId: 'd04a8035-abc8-4a5e-bffb-18f968043095', name: 'Late shift', roundCount: 5 }

test('a closed room refreshes the visible saved games list', async ({ page, game }) => {
  let assembling = true
  await page.route('**/api/games/resumable', (route) => route.fulfill({ json: [
    { ...saved, playerCount: 2, lastPlayedAt: Date.now(), assembling },
  ] }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Saved games' }).click()
  const row = page.getByRole('button', { name: /Late shift/ })
  await expect(row).toContainText('Join room')
  assembling = false
  await game.control({ type: 'assembly-closed' })
  await expect(row).toContainText('Open room')
})

test('past results show the roster and restore focus to the selected game', async ({ page }) => {
  const game = { ...saved, endedAt: Date.now(), ending: 'FINISHED', won: true, winnerUsername: 'Player 1' }
  await page.route('**/api/games/past', (route) => route.fulfill({ json: [game] }))
  await page.route(`**/api/games/past/${GAME_ID}`, (route) => route.fulfill({ json: { game, players: [
    { username: 'Player 1', robotDesignId: 'tank', colorHex: '#ff7766', lastCheckpoint: 2, winner: true, left: false },
  ] } }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Past games' }).click()
  const row = page.getByRole('button', { name: /Late shift.*You won/ })
  await row.click()
  await expect(row).toBeHidden()
  await expect(page.getByRole('listitem')).toContainText('Tank')
  await expect(page.getByText('Winner')).toBeVisible()
  await page.getByRole('button', { name: '← Past games' }).click()
  await expect(row).toBeFocused()
})

test('the same player can propose adjournment again without blocking programming', async ({ page, game }) => {
  await openGame(page)
  const proposal = { proposalId: GAME_ID, action: { kind: 'ADJOURN_GAME' as const }, votesRequired: 2 }
  const vote = page.getByRole('button', { name: 'Adjourn now' })
  for (const voters of [[OTHER_PLAYER_ID], [], [OTHER_PLAYER_ID]]) {
    await game.control({ type: 'votes', proposals: [{ ...proposal, voters }] })
    await expect(vote).toBeVisible({ visible: voters.length > 0 })
  }
  await page.getByRole('region', { name: 'Programming hand' }).getByRole('button').first().click()
  await expect(page.getByRole('button', { name: /remove from register 1/ })).toBeVisible()
  await game.control({ type: 'connection-changed', payload: { gameId: GAME_ID, playerId: PLAYER_ID, connected: false, paused: true } })
  await expect(page.locator('.game-popup').getByRole('button', { name: 'Adjourn now' })).toBeVisible()
})
