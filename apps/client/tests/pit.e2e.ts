import type { Locator, Page } from '@playwright/test'
import { expect, openGame, playRegisterPreview, test } from './game-fixture.ts'
import { GAME_ID, OTHER_PLAYER_ID, OTHER_ROBOT_ID, PLAYER_ID, ROBOT_ID, type FixtureControl, type FixtureSnapshot } from './game-fixture-data.ts'
import { reconnect } from './browserClient.ts'

const ROUND = [
  {
    gameId: GAME_ID, playerId: PLAYER_ID, registerIndex: 0, robotId: ROBOT_ID, instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1',
    position: { coordinate: { x: 5, y: 4 }, orientation: 'NORTH' }, pushedRobots: [], reboots: [],
  },
  {
    gameId: GAME_ID, playerId: PLAYER_ID, registerIndex: 1, robotId: ROBOT_ID, instruction: 'MOVE_2', resolvedInstruction: 'MOVE_2',
    position: { coordinate: { x: 1, y: 9 }, orientation: 'EAST' }, pushedRobots: [],
    reboots: [{ robotId: ROBOT_ID, fellAt: { x: 5, y: 3 }, landedAt: { x: 1, y: 9 } }],
  },
] as const

// MOVE_3 north from (5,5) falls into the pit at (5,3) and reboots on (5,4), a tile it drove over.
const REBOOT_ON_PATH = [{
  gameId: GAME_ID, playerId: PLAYER_ID, registerIndex: 0, robotId: ROBOT_ID, instruction: 'MOVE_3', resolvedInstruction: 'MOVE_3',
  position: { coordinate: { x: 5, y: 4 }, orientation: 'NORTH' }, pushedRobots: [],
  reboots: [{ robotId: ROBOT_ID, fellAt: { x: 5, y: 3 }, landedAt: { x: 5, y: 4 } }],
}] as const

// Nathan's multiplayer route on this board: MOVE_3 north from (5,5) pushes the other robot
// from (5,4) into the pit at (5,2). It reboots back on (5,4), so pushedRobots leaves it out,
// and then this robot drives in after it and reboots on (1,9).
const PUSH_INTO_PIT = [{
  gameId: GAME_ID, playerId: PLAYER_ID, registerIndex: 0, robotId: ROBOT_ID, instruction: 'MOVE_3', resolvedInstruction: 'MOVE_3',
  position: { coordinate: { x: 1, y: 9 }, orientation: 'NORTH' }, pushedRobots: [],
  reboots: [
    { robotId: OTHER_ROBOT_ID, fellAt: { x: 5, y: 2 }, landedAt: { x: 5, y: 4 } },
    { robotId: ROBOT_ID, fellAt: { x: 5, y: 2 }, landedAt: { x: 1, y: 9 } },
  ],
}] as const

type Game = Readonly<{ initial: FixtureSnapshot; control: (control: FixtureControl) => Promise<FixtureSnapshot> }>

async function openPitBoard(page: Page, game: Game, pit = { x: 5, y: 3 }, otherRobotAt?: { x: number; y: number }, turntable = false) {
  await page.clock.install()
  const state = {
    ...game.initial.state,
    players: [...game.initial.state.players, {
      ...game.initial.state.players[0], playerId: OTHER_PLAYER_ID, username: 'Pusher',
    }],
    board: {
      ...game.initial.state.board,
      tiles: game.initial.state.board.tiles.map((tile) => {
        if (tile.position.x === pit.x && tile.position.y === pit.y) return { ...tile, type: 'PIT' as const }
        return turntable && tile.type === 'REBOOT' ? { ...tile, clearanceDirection: 'EAST' as const } : tile
      }),
    },
    robots: game.initial.state.robots.map((robot) => {
      if (turntable && robot.robotId === ROBOT_ID) return { ...robot, robotSpriteId: 'fork-clamp', colour: '#4d8deb' }
      return robot.robotId === OTHER_ROBOT_ID && otherRobotAt
        ? { ...robot, position: { ...robot.position, coordinate: otherRobotAt } } : robot
    }),
  }
  await game.control({ type: 'joined-state', state, hand: game.initial.cards, programSubmitted: false })
  if (turntable) await openGame(page, 320, 700)
  else await openGame(page)
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
}

// Where the tank is drawn at the start and halfway through what it is currently animating.
function drawnAt(tank: Locator) {
  return tank.evaluate((element) => {
    const animations = element.getAnimations()
    const saved = animations.map((animation) => animation.currentTime)
    const sample = (progress: number) => {
      for (const animation of animations) {
        animation.currentTime = Number(animation.effect?.getComputedTiming().duration ?? 0) * progress
      }
      const { left, top } = getComputedStyle(element)
      return `${left} ${top}`
    }
    const samples = [sample(0), sample(0.5)]
    animations.forEach((animation, index) => { animation.currentTime = saved[index] })
    return samples
  })
}

function opacity(tank: Locator) {
  return tank.evaluate((element) => getComputedStyle(element).opacity)
}

async function expectDriving(tank: Locator) {
  await expect.poll(async () => {
    const [start, midway] = await drawnAt(tank)
    return midway !== start
  }).toBe(true)
}

async function expectStill(tank: Locator) {
  const [start, midway] = await drawnAt(tank)
  expect(midway).toBe(start)
}

test('highlights the pushing card until the pushed robot finishes rebooting', async ({ page, game }) => {
  await openPitBoard(page, game, { x: 5, y: 4 }, { x: 5, y: 6 })
  const pusher = page.locator(`[data-robot-id="${OTHER_ROBOT_ID}"]`).first()
  const faller = page.locator(`[data-robot-id="${ROBOT_ID}"]`).first()
  const panel = page.getByRole('region', { name: 'Player Interaction Console' })
  const card = page.getByRole('group', { name: /^Pusher,/ }).locator('.other-player__slot').first()
  const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  const startedAction = {
    ...ROUND[0], robotId: OTHER_ROBOT_ID, playerId: OTHER_PLAYER_ID,
    position: { coordinate: { x: 5, y: 5 }, orientation: 'NORTH' },
    pushedRobots: [{ robotId: ROBOT_ID, position: { coordinate: { x: 5, y: 4 }, orientation: 'NORTH' } }],
  } as const
  await game.control({
    type: 'decision-group',
    group: { id, playerId: PLAYER_ID, decisions: [{
      id, kind: 'reboot', robotId: ROBOT_ID, registerIndex: 0,
      orientation: 'NORTH', options: ['NORTH', 'EAST', 'SOUTH', 'WEST'], fellAt: { x: 5, y: 4 },
    }] },
    startedAction,
  })
  await expect(page.getByRole('group', { name: /Pusher.*Register 1: Move 1.*executing/i })).toBeVisible()
  await page.clock.runFor(150)
  await expect(pusher).toHaveAttribute('data-board-tile', '5,5')
  await expectDriving(pusher)
  await expect(faller).toHaveAttribute('data-board-tile', '5,4')
  await expectDriving(faller)
  await expect(panel).toHaveCount(0)
  await page.clock.runFor(350)
  await expect(faller).toHaveAttribute('data-playback-phase', 'pit-fall')
  await page.clock.runFor(450)
  await expect(panel.getByRole('heading')).toHaveText('Reboot · Register 1')
  await expect(card).toHaveAttribute('data-active', 'true')
  await expect(page.locator('.register[aria-current="step"]')).toHaveCount(0)
  await panel.getByRole('button', { name: 'Done' }).click()

  const completed = {
    robotId: ROBOT_ID, fellAt: { x: 5, y: 4 }, landedAt: { x: 1, y: 9 }, orientation: 'NORTH',
  } as const
  await game.control({ type: 'decision-group', completedReboot: completed })
  await expect(faller).toHaveAttribute('data-playback-phase', 'pit-respawn')
  await game.control({
    type: 'round', deferHand: true,
    actions: [{
      ...startedAction, rebootsStaged: true, reboots: [completed],
      pushedRobots: [{ robotId: ROBOT_ID, position: { coordinate: completed.landedAt, orientation: 'NORTH' } }],
    }],
  })
  await expect(card).toHaveAttribute('data-active', 'true')
  await page.clock.runFor(900)
  await expect(faller).not.toHaveAttribute('data-playback-phase')
  await page.clock.runFor(150)
  await expect(card).toHaveAttribute('data-played', 'true')
  await expect(card).not.toHaveAttribute('data-active', 'true')
})

for (const viewer of ['owner', 'observer'] as const) {
  test(`restores the self-reboot card for the ${viewer} on reconnect`, async ({ page, game }) => {
    const owner = viewer === 'owner'
    const playerId = owner ? PLAYER_ID : OTHER_PLAYER_ID
    const robotId = owner ? ROBOT_ID : OTHER_ROBOT_ID
    await openPitBoard(page, game, { x: 5, y: 3 }, { x: 5, y: 4 })
    const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    const fellAt = { x: 5, y: 3 }
    const choice = {
      id, kind: 'reboot', robotId, registerIndex: 1,
      orientation: 'NORTH', options: ['NORTH', 'EAST', 'SOUTH', 'WEST'], fellAt,
    } as const
    const action = {
      ...ROUND[1], playerId, robotId, instruction: 'AGAIN',
      position: { coordinate: { x: 5, y: 4 }, orientation: 'NORTH' }, reboots: [],
    } as const
    const pending = await game.control({
      type: 'decision-group', group: { id, playerId, decisions: [choice] }, startedAction: action,
    })
    await game.control({
      type: 'joined-state', hand: owner ? [] : pending.cards, programSubmitted: false,
      state: {
        ...pending.state,
        robots: pending.state.robots.map((robot) => robot.robotId === robotId
          ? { ...robot, position: action.position } : robot),
      },
    })
    await reconnect(page)

    const card = (owner ? page.locator('.register__card')
      : page.getByRole('group', { name: /^Pusher,/ }).locator('.other-player__slot')).nth(1)
    const robot = page.locator(`[data-robot-id="${robotId}"]`).first()
    await expect(robot).toHaveAttribute('data-playback-phase', 'pit-enter')
    await expect(card).toHaveAttribute('data-active', 'true')
    await expect(card.locator('.program-card__icon')).toBeVisible()
    if (owner) await expect(card.getByRole('img', { name: 'Again' })).toBeVisible()
    else await expect(card).toContainText('Again')

    await page.clock.runFor(350)
    await expect(robot).toHaveAttribute('data-playback-phase', 'pit-fall')
    await page.clock.runFor(450)
    const panel = page.getByRole('region', { name: 'Player Interaction Console' })
    if (owner) {
      const done = panel.getByRole('button', { name: 'Done' })
      await expect(done).toBeVisible()
      await done.click()
    } else {
      await expect(panel).toHaveText('Waiting for Pusher to choose.')
    }
    await expect(card).toHaveAttribute('data-active', 'true')

    const completed = { robotId, fellAt, landedAt: { x: 1, y: 9 }, orientation: 'NORTH' } as const
    await game.control({ type: 'decision-group', completedReboot: completed })
    await expect(robot).toHaveAttribute('data-playback-phase', 'pit-respawn')
    await game.control({
      type: 'round',
      actions: [{
        ...action, rebootsStaged: true, reboots: [completed],
        position: { coordinate: completed.landedAt, orientation: completed.orientation },
      }],
    })
    await page.clock.runFor(450)
    await expect(card).toHaveAttribute('data-active', 'true')
    await expect(robot).toHaveAttribute('data-playback-phase', 'pit-respawn')
    await page.clock.runFor(450)
    await expect(robot).not.toHaveAttribute('data-playback-phase')
    await page.clock.runFor(150)
    await expect(robot).toHaveAttribute('data-board-tile', '1,9')
    await expect(card).not.toHaveAttribute('data-active', 'true')
    await expect(card).toHaveAttribute('data-empty', 'true')
  })
}

test('opens the choice after the fall, then clears the pad and plays the respawn once', async ({ page, game }) => {
  const pad = { x: 1, y: 9 }
  await openPitBoard(page, game, { x: 5, y: 3 }, pad, true)
  const tank = page.locator(`[data-robot-id="${ROBOT_ID}"]`).first()
  const blocker = page.locator(`[data-robot-id="${OTHER_ROBOT_ID}"]`).first()
  const from = { coordinate: pad, orientation: 'NORTH' } as const
  const to = { coordinate: { x: 2, y: 9 }, orientation: 'NORTH' } as const
  const panel = page.getByRole('region', { name: 'Player Interaction Console' })
  const choice = {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', kind: 'reboot', options: ['NORTH', 'EAST', 'SOUTH', 'WEST'], robotId: ROBOT_ID,
    orientation: 'NORTH', registerIndex: 1, fellAt: { x: 5, y: 3 },
  } as const
  const completed = {
    robotId: choice.robotId, fellAt: choice.fellAt, landedAt: pad, orientation: 'WEST',
    clearance: { robotId: OTHER_ROBOT_ID, from, to },
  } as const
  await game.control({ type: 'decision-group', group: { id: choice.id, playerId: PLAYER_ID, decisions: [choice] } })
  await expect(tank).toHaveAttribute('data-playback-phase', 'pit-enter')
  await expect(panel).toHaveCount(0)
  await expect(blocker).toHaveAttribute('data-board-tile', '1,9')
  await page.clock.runFor(525)
  await expect(tank).toHaveAttribute('data-playback-phase', 'pit-fall')
  await expect(panel).toHaveCount(0)
  await expect(blocker).toHaveAttribute('data-board-tile', '1,9')
  await page.clock.runFor(450)
  await expect(panel.getByRole('heading')).toHaveText('Reboot · Register 2')
  await expect(tank).toHaveAttribute('data-playback-phase', 'pit-waiting')
  await expect(panel.locator('.robot-preview')).toHaveAttribute('style', /--robot-colour:\s*#4d8deb/)
  await expect(panel.locator('.robot-preview svg').first()).toHaveAttribute('viewBox', '0 0 84 84')
  await expect(page.getByRole('img', { name: 'Reboot clearance: east' }).first()).toBeVisible()
  const rotor = panel.locator('.reboot-facing__rotor')
  const left = panel.getByRole('button', { name: 'Turn left 90 degrees' })
  await left.click()
  await expect(rotor).toHaveAttribute('style', /-90deg/)
  await left.press('ArrowRight')
  await expect(rotor).toHaveAttribute('style', /:\s*0deg/)
  await left.click()
  await panel.getByRole('button', { name: 'Done' }).click()
  expect((await game.snapshot()).choices).toEqual([{ groupId: choice.id, answers: [{ decisionId: choice.id, option: 'WEST' }] }])
  await game.control({ type: 'decision-group', completedReboot: completed })
  await game.control({ type: 'round', actions: [{
    ...ROUND[1], rebootsStaged: true,
    position: { coordinate: pad, orientation: 'WEST' },
    pushedRobots: [{ robotId: OTHER_ROBOT_ID, position: to }],
    reboots: [completed],
  }] })
  await expect(panel).toHaveCount(0)
  await expect(tank).toHaveAttribute('data-playback-phase', 'pit-clearance')
  await expect(blocker).toHaveAttribute('data-board-tile', '2,9')
  await expectDriving(blocker)
  await page.clock.runFor(350)
  await expect(tank).toHaveAttribute('data-playback-phase', 'pit-respawn')
  await expect(tank).toHaveAttribute('style', /--board-piece-angle:\s*-90deg/)
  await expectStill(tank)
  await page.clock.runFor(1500)
  await expect(tank).not.toHaveAttribute('data-playback-phase')
  await expect(tank).toHaveAttribute('data-board-tile', '1,9')
})

test('falls into the pit and pops up on the reboot tile while its arrows spin', async ({ page, game }) => {
  await openPitBoard(page, game)
  const tank = page.locator(`[data-robot-id="${ROBOT_ID}"]`).first()
  const hole = page.locator('[data-board-tile-type="hole"][data-board-tile="5,3"]')
  const arrows = page.locator('[data-board-component="reboot3"][data-board-tile="1,9"]')
  await game.control({ type: 'round', actions: [...ROUND] })

  await playRegisterPreview(page, 0)
  await expect(tank).toHaveAttribute('data-board-tile', '5,4')
  await expect(tank).not.toHaveAttribute('data-playback-phase')
  await expectDriving(tank)
  await page.clock.runFor(350)

  await playRegisterPreview(page, 1)
  await expect(tank).toHaveAttribute('data-playback-phase', 'pit-enter')
  await expect(tank).toHaveAttribute('data-board-tile', '5,3')
  await expectDriving(tank)
  await expect(hole).not.toHaveAttribute('data-pit-active')
  await page.clock.runFor(350)

  await expect(tank).toHaveAttribute('data-playback-phase', 'pit-fall')
  await expect(tank).toHaveAttribute('data-board-tile', '5,3')
  await expect(hole).toHaveAttribute('data-pit-active', 'true')
  await expect.poll(() => opacity(tank)).toBe('0')
  await page.clock.runFor(450)

  await expect(tank).toHaveAttribute('data-playback-phase', 'pit-respawn')
  await expect(tank).toHaveAttribute('data-board-tile', '1,9')
  await expect(hole).not.toHaveAttribute('data-pit-active')
  await expectStill(tank)
  await expect(arrows).toHaveAttribute('data-reboot-active', 'true')
  await expect(arrows.locator('use')).toHaveCSS('animation-name', 'reboot-spin')
  await expect(tank.locator(':scope > g')).toHaveCSS('animation-name', 'reboot-pop')
  await expect(page.locator('[data-reboot-active]')).toHaveCount(4)
  await page.clock.runFor(900)

  await expect(tank).not.toHaveAttribute('data-playback-phase')
  await expect(tank).toHaveAttribute('data-board-tile', '1,9')
  await expect.poll(() => opacity(tank)).toBe('1')
  await expect(page.locator('[data-pit-active]')).toHaveCount(0)
  await expect(page.locator('[data-reboot-active]')).toHaveCount(0)
})

test('shows the fall when the robot reboots on a tile it drove over', async ({ page, game }) => {
  await openPitBoard(page, game)
  const tank = page.locator(`[data-robot-id="${ROBOT_ID}"]`).first()
  const hole = page.locator('[data-board-tile-type="hole"][data-board-tile="5,3"]')
  await game.control({ type: 'round', actions: [...REBOOT_ON_PATH] })

  await playRegisterPreview(page, 0)
  await expect(tank).toHaveAttribute('data-playback-phase', 'pit-enter')
  await expect(tank).toHaveAttribute('data-board-tile', '5,3')
  await expectDriving(tank)
  await page.clock.runFor(525)

  await expect(tank).toHaveAttribute('data-playback-phase', 'pit-fall')
  await expect(hole).toHaveAttribute('data-pit-active', 'true')
  await page.clock.runFor(450)

  await expect(tank).toHaveAttribute('data-playback-phase', 'pit-respawn')
  await expect(tank).toHaveAttribute('data-board-tile', '5,4')
  await expect(page.locator('[data-reboot-active]')).toHaveCount(0)
  await page.clock.runFor(900)

  await expect(tank).not.toHaveAttribute('data-playback-phase')
  await expect(tank).toHaveAttribute('data-board-tile', '5,4')
})

test('animates only the robot that is rebooting when a push sends two robots into a pit', async ({ page, game }) => {
  await openPitBoard(page, game, { x: 5, y: 2 }, { x: 5, y: 4 })
  const actor = page.locator(`[data-robot-id="${ROBOT_ID}"]`).first()
  const pushed = page.locator(`[data-robot-id="${OTHER_ROBOT_ID}"]`).first()
  await game.control({ type: 'round', actions: [...PUSH_INTO_PIT] })

  await playRegisterPreview(page, 0)
  await expect(pushed).toHaveAttribute('data-playback-phase', 'pit-enter')
  await expect(pushed).toHaveAttribute('data-board-tile', '5,2')
  await expect(actor).not.toHaveAttribute('data-playback-phase')
  await expect(actor).toHaveAttribute('data-board-tile', '5,5')
  await page.clock.runFor(525)

  await expect(pushed).toHaveAttribute('data-playback-phase', 'pit-fall')
  await expect(actor).not.toHaveAttribute('data-playback-phase')
  await expect.poll(() => opacity(pushed)).toBe('0')
  expect(await opacity(actor)).toBe('1')
  await expect(actor).toHaveAttribute('data-board-tile', '5,3')
  await page.clock.runFor(525)

  await expect(pushed).toHaveAttribute('data-playback-phase', 'pit-respawn')
  await expect(pushed).toHaveAttribute('data-board-tile', '5,4')
  await expect(page.locator('[data-reboot-active]')).toHaveCount(0)
  await page.clock.runFor(900)

  await expect(actor).toHaveAttribute('data-playback-phase', 'pit-enter')
  await expect(actor).toHaveAttribute('data-board-tile', '5,2')
  await expect(pushed).not.toHaveAttribute('data-playback-phase')
  await expect.poll(() => opacity(pushed)).toBe('1')
  await page.clock.runFor(350)

  await expect(actor).toHaveAttribute('data-playback-phase', 'pit-fall')
  await expect(pushed).not.toHaveAttribute('data-playback-phase')
  await page.clock.runFor(450)

  await expect(actor).toHaveAttribute('data-playback-phase', 'pit-respawn')
  await expect(actor).toHaveAttribute('data-board-tile', '1,9')
  await expect(page.locator('[data-reboot-active][data-board-tile="1,9"]')).toHaveCount(4)
  await expect(pushed.locator(':scope > g')).not.toHaveCSS('animation-name', 'reboot-pop')
  await page.clock.runFor(900)

  await expect(actor).not.toHaveAttribute('data-playback-phase')
  await expect(pushed).not.toHaveAttribute('data-playback-phase')
  await expect(pushed).toHaveAttribute('data-board-tile', '5,4')
})

test('skips every pit phase with reduced motion', async ({ page, game }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openPitBoard(page, game)
  const tank = page.locator(`[data-robot-id="${ROBOT_ID}"]`).first()
  await game.control({ type: 'round', actions: [...ROUND] })

  await expect(tank).toHaveAttribute('data-board-tile', '5,4')
  await page.clock.runFor(200)
  await expect(tank).toHaveAttribute('data-board-tile', '1,9')
  await expect(tank).not.toHaveAttribute('data-playback-phase')
  await expect(page.locator('[data-pit-active]')).toHaveCount(0)
  await expect(page.locator('[data-reboot-active]')).toHaveCount(0)
  await expectStill(tank)
})
