import { GAME_ID, PLAYER_ID } from './game-fixture-data.ts'
import { expect, openGame, test } from './game-fixture.ts'

test('shows energy from the snapshot and takes the cube off the board when a robot collects it', async ({ page, game }) => {
  const state = {
    ...game.initial.state,
    players: game.initial.state.players.map((player) => ({ ...player, energy: 2 })),
    board: {
      ...game.initial.state.board,
      tiles: game.initial.state.board.tiles.map((tile) =>
        tile.position.x === 4 && tile.position.y === 4
          ? { position: tile.position, type: 'ENERGY' as const, energyCube: true }
          : tile),
    },
  }
  await game.control({ type: 'joined-state', state, hand: game.initial.cards, programSubmitted: false })
  await openGame(page)

  const energy = page.getByRole('heading', { name: 'Energy', exact: true }).locator('..')
  await expect(energy.getByRole('img')).toHaveAccessibleName('2 energy')
  await expect(page.getByRole('img', { name: 'Energy space', exact: true })).toHaveCount(1)
  await expect(page.getByRole('img', { name: 'Energy cube', exact: true })).toHaveCount(1)

  await game.control({ type: 'inject-environment', result: {
    gameId: GAME_ID, kind: 'ENERGY',
    energyCollected: [{ playerId: PLAYER_ID, position: { x: 4, y: 4 }, source: 'SPACE', energy: 3 }],
  } })

  await expect(energy.getByRole('img')).toHaveAccessibleName('3 energy')
  await expect(page.getByRole('img', { name: 'Energy cube', exact: true })).toHaveCount(0)
  await expect(page.locator('[data-board-component^="energyCube"][data-board-tile="4,4"]').first())
    .toHaveAttribute('data-energy-taken', 'true')
})
