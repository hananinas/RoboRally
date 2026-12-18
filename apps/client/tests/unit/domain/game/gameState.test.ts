import type {
  Card,
  EnvironmentStepResolved,
  GameInitialization,
  ProgramCardIds,
  PublicGameState,
  RobotActionResolved,
} from '@robo-rally/game-events'
import { describe, expect, it } from 'vitest'
import {
  canFinishUpgrade,
  canProgram,
  canUseUpgrades,
  createClientGameState,
  createSubmission,
  gameStateReducer,
  getFinalStandings,
  getOtherPlayers,
  getShownRound,
  isUpgrading,
  isSubmittableProgram,
  moveCard,
  placeCard,
  REGISTER_COUNT,
  removeCard,
  USER_ALREADY_IN_GAME_MESSAGE,
  type ClientGameState,
  type ProgramCard,
  type Registers,
} from '../../../../src/domain/game/gameState.ts'

const cards: readonly Card[] = [
  { id: '10000000-0000-4000-8000-000000000001', instruction: 'MOVE_1' },
  { id: '10000000-0000-4000-8000-000000000002', instruction: 'TURN_LEFT' },
  { id: '10000000-0000-4000-8000-000000000003', instruction: 'MOVE_1' },
  { id: '10000000-0000-4000-8000-000000000004', instruction: 'TURN_LEFT' },
  { id: '10000000-0000-4000-8000-000000000005', instruction: 'MOVE_1' },
  { id: '10000000-0000-4000-8000-000000000006', instruction: 'MOVE_1' },
]
const selectedCardIds: ProgramCardIds = [
  cards[4].id,
  cards[0].id,
  cards[3].id,
  cards[1].id,
  cards[2].id,
]
const firstCard: ProgramCard = cards[0]
const secondCard: ProgramCard = cards[1]
const emptyRegisters: Registers = Object.freeze(
  Array.from({ length: REGISTER_COUNT }, () => null),
)
const robotId = '30000000-0000-4000-8000-000000000001'
const stationaryRobotId = '30000000-0000-4000-8000-000000000002'
const publicState: PublicGameState = {
  gameId: '40000000-0000-4000-8000-000000000001',
  serverTime: 0,
  programmingTimer: { status: 'IDLE' },
  phase: 'PROGRAMMING',
  paused: false,
  aborted: false,
  checkpointCount: 0,
  currentRound: 1,
  winner: null,
  upgradeShop: null,
  players: [
    { playerId: '50000000-0000-4000-8000-000000000001', lastCheckpoint: 0, energy: 0, upgrades: [], username: 'First', connected: true, programSubmitted: false, upgradeDone: false, registers: [{ status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }] },
    { playerId: '50000000-0000-4000-8000-000000000002', lastCheckpoint: 0, energy: 0, upgrades: [], username: 'Second', connected: true, programSubmitted: false, upgradeDone: false, registers: [{ status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }] },
  ],
  antenna: { x: 2, y: 0, angle: Math.PI / 2 },
  board: {
    width: 5,
    height: 5,
    tiles: Array.from({ length: 25 }, (_, index) => ({
      position: { x: index % 5, y: Math.floor(index / 5) },
      type: index === 0 ? 'REBOOT' : 'EMPTY',
    })),
  },
  robots: [
    {
      robotId,
      robotDesignId: 'tank',
      colour: '#A66BE0',
      playerId: '50000000-0000-4000-8000-000000000001',
      position: { coordinate: { x: 2, y: 3 }, orientation: 'NORTH' },
    },
    {
      robotId: stationaryRobotId,
      robotDesignId: 'scout',
      colour: '#4DC9C0',
      playerId: '50000000-0000-4000-8000-000000000002',
      position: { coordinate: { x: 4, y: 4 }, orientation: 'EAST' },
    },
  ],
}
const actions: readonly RobotActionResolved[] = [
  { gameId: publicState.gameId, playerId: publicState.robots[0].playerId, registerIndex: 0, pushedRobots: [], reboots: [], robotId, instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1', position: { coordinate: { x: 2, y: 2 }, orientation: 'NORTH' } },
  { gameId: publicState.gameId, playerId: publicState.robots[0].playerId, registerIndex: 1, pushedRobots: [], reboots: [], robotId, instruction: 'TURN_LEFT', resolvedInstruction: 'TURN_LEFT', position: { coordinate: { x: 2, y: 2 }, orientation: 'WEST' } },
  { gameId: publicState.gameId, playerId: publicState.robots[0].playerId, registerIndex: 2, pushedRobots: [], reboots: [], robotId, instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1', position: { coordinate: { x: 1, y: 2 }, orientation: 'WEST' } },
  { gameId: publicState.gameId, playerId: publicState.robots[0].playerId, registerIndex: 3, pushedRobots: [], reboots: [], robotId, instruction: 'TURN_LEFT', resolvedInstruction: 'TURN_LEFT', position: { coordinate: { x: 1, y: 2 }, orientation: 'SOUTH' } },
  { gameId: publicState.gameId, playerId: publicState.robots[0].playerId, registerIndex: 4, pushedRobots: [], reboots: [], robotId, instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1', position: { coordinate: { x: 1, y: 3 }, orientation: 'SOUTH' } },
]
const hand = { gameId: publicState.gameId, playerId: publicState.robots[0].playerId, cards }

const result: GameInitialization = {
  outcome: 'JOINED',
  assignment: { gameId: publicState.gameId, playerId: publicState.robots[0].playerId, robotId },
  state: publicState,
  hand: cards,
  program: [null, null, null, null, null],
  programSubmitted: false,
}

function programmingState(): ClientGameState {
  return gameStateReducer(createClientGameState(), { type: 'joined', result })
}

describe('join initialization', () => {
  it('initializes assignment, board and hand together and accepts subsequent events', () => {
    const state = gameStateReducer(createClientGameState(), { type: 'joined', result })
    expect(state.board?.antenna).toEqual(publicState.antenna)
    expect(state.board?.cells.filter((cell) => cell.reboot).map(({ x, y }) => ({ x, y }))).toEqual([{ x: 0, y: 0 }])
    expect(state.assignment).toEqual(result.assignment)
    expect(state.board).not.toBeNull()
    expect(state.hand).toEqual(cards)
    expect(state.playback.robots).toHaveLength(publicState.robots.length)
    expect(canProgram(state)).toBe(true)
    const updated = gameStateReducer(state, { type: 'robot.actionResolved', payload: actions[0] })
    expect(updated.playback.active).toMatchObject(actions[0])
  })

  it('preserves an executing phase with an empty initial hand', () => {
    const state = gameStateReducer(createClientGameState(), {
      type: 'joined', result: { ...result, state: { ...publicState, phase: 'EXECUTING' }, hand: [] },
    })
    expect(state.phase).toBe('EXECUTING')
    expect(state.handVersion).toBe(0)
    expect(canProgram(state)).toBe(false)
  })

  it('joins an aborted game and gameplay is disabled', () => {
    const state = gameStateReducer(createClientGameState(), {
      type: 'joined', result: { ...result, state: { ...publicState, aborted: true } },
    })
    expect(state.aborted).toBe(true)
    expect(state.error).toBe('This game has encountered an error and cannot continue.')
    expect(canProgram(state)).toBe(false)
  })

  it('replaces old state on join and preserves accepted submission status', () => {
    const state = gameStateReducer(selectProgram(), {
      type: 'joined', result: { ...result, programSubmitted: true },
    })
    expect(state.registers).toEqual(emptyRegisters)
    expect(state.submission).toBe('accepted')
    expect(canProgram(state)).toBe(false)
  })

  it('treats an empty hand after submitting as ready, not as waiting for cards', () => {
    const state = gameStateReducer(createClientGameState(), {
      type: 'joined', result: { ...result, hand: [], programSubmitted: true },
    })
    expect(state.handReady).toBe(true)
    expect(state.submission).toBe('accepted')
    expect(canProgram(state)).toBe(false)
  })
})

function selectProgram(state = programmingState()): ClientGameState {
  for (const [registerIndex, cardId] of selectedCardIds.entries()) {
    state = gameStateReducer(state, { type: 'place', cardId, registerIndex })
  }
  return state
}

it('restores a saved selection and closes programming on a timer event', () => {
  const program = [cards[2], null, cards[0], null, null] as const
  let state = gameStateReducer(createClientGameState(), { type: 'joined', result: { ...result, program } })
  expect(state.registers).toEqual(program)
  expect(canProgram(state)).toBe(true)
  state = gameStateReducer(state, { type: 'program.timerChanged', payload: {
    gameId: hand.gameId, serverTime: 100, timer: { status: 'CLOSED' },
  } })
  expect(canProgram(state)).toBe(false)
})

it('preserves a timeout program when departure finishes the previous playback', () => {
  let state = selectProgram()
  state = gameStateReducer(state, { type: 'robot.actionResolved', payload: {
    ...actions[4], robotId: stationaryRobotId, playerId: publicState.players[1].playerId,
  } })
  state = gameStateReducer(state, { type: 'cards.dealt', payload: hand })
  const program = [cards[5], cards[3], cards[0], cards[4], cards[1]] as const
  state = gameStateReducer(state, { type: 'program.finalized', payload: {
    gameId: hand.gameId, playerId: hand.playerId, reason: 'TIMEOUT', cards: program,
  } })
  state = gameStateReducer(state, { type: 'game.playerLeft', payload: {
    gameId: hand.gameId, playerId: publicState.players[1].playerId, robotId: stationaryRobotId,
  } })
  expect(state.pendingHand).toBeNull()
  expect(state.handReady).toBe(true)
  expect(state.registers).toEqual(program)
  expect(state.submission).toBe('accepted')
  expect(canProgram(state)).toBe(false)
})

describe('placeCard', () => {
  it('places a card without changing the original registers', () => {
    const result = placeCard(emptyRegisters, firstCard, 2)

    expect(result).toEqual([null, null, firstCard, null, null])
    expect(result).not.toBe(emptyRegisters)
    expect(emptyRegisters).toEqual([null, null, null, null, null])
  })

  it('overwrites an occupied register, and rejects duplicate and invalid placements', () => {
    const occupiedRegisters = placeCard(emptyRegisters, firstCard, 0)

    expect(placeCard(occupiedRegisters, secondCard, 0)).toEqual(
      [secondCard, null, null, null, null],
    )
    expect(placeCard(occupiedRegisters, firstCard, 1)).toBe(
      occupiedRegisters,
    )
    expect(placeCard(emptyRegisters, firstCard, -1)).toBe(emptyRegisters)
    expect(placeCard(emptyRegisters, firstCard, REGISTER_COUNT)).toBe(
      emptyRegisters,
    )
    expect(placeCard(emptyRegisters, firstCard, 1.5)).toBe(emptyRegisters)
  })
})

describe('removeCard', () => {
  it('removes a card without changing the original registers', () => {
    const occupiedRegisters = placeCard(emptyRegisters, firstCard, 2)
    const result = removeCard(occupiedRegisters, 2)

    expect(result).toEqual(emptyRegisters)
    expect(result).not.toBe(occupiedRegisters)
    expect(occupiedRegisters[2]).toBe(firstCard)
  })

  it('preserves the registers when no card can be removed', () => {
    expect(removeCard(emptyRegisters, 0)).toBe(emptyRegisters)
    expect(removeCard(emptyRegisters, -1)).toBe(emptyRegisters)
    expect(removeCard(emptyRegisters, REGISTER_COUNT)).toBe(emptyRegisters)
    expect(removeCard(emptyRegisters, 1.5)).toBe(emptyRegisters)
  })
})
describe('moveCard', () => {
  const firstAndLast: Registers = [firstCard, null, null, null, secondCard]

  it('swaps two cards without changing the original registers', () => {
    const result = moveCard(firstAndLast, 0, 4)

    expect(result).toEqual([secondCard, null, null, null, firstCard])
    expect(result).not.toBe(firstAndLast)
    expect(firstAndLast[0]).toBe(firstCard)
  })

  it('moves a card into an empty register', () => {
    expect(moveCard(firstAndLast, 0, 2)).toEqual([null, null, firstCard, null, secondCard])
  })

  it('preserves the registers when no card can be moved', () => {
    expect(moveCard(firstAndLast, 0, 0)).toBe(firstAndLast)
    expect(moveCard(firstAndLast, 1, 4)).toBe(firstAndLast)
    expect(moveCard(firstAndLast, -1, 4)).toBe(firstAndLast)
    expect(moveCard(firstAndLast, 0, REGISTER_COUNT)).toBe(firstAndLast)
    expect(moveCard(firstAndLast, 0, 1.5)).toBe(firstAndLast)
  })

  it('swaps through the reducer, and the swap can be undone', () => {
    let state = programmingState()
    state = gameStateReducer(state, { type: 'place', cardId: firstCard.id, registerIndex: 0 })
    state = gameStateReducer(state, { type: 'place', cardId: secondCard.id, registerIndex: 4 })

    const swapped = gameStateReducer(state, { type: 'move', fromIndex: 0, toIndex: 4 })
    expect(swapped.registers[0]).toBe(secondCard)
    expect(swapped.registers[4]).toBe(firstCard)

    expect(gameStateReducer(swapped, { type: 'undo' }).registers).toEqual(state.registers)
  })
})

describe('undo, redo, and clear', () => {
  it('undoes and redoes a placement', () => {
    const empty = programmingState()
    const placed = gameStateReducer(empty, { type: 'place', cardId: firstCard.id, registerIndex: 0 })

    expect(placed.registers[0]).toBe(firstCard)

    const undone = gameStateReducer(placed, { type: 'undo' })
    expect(undone.registers).toEqual(empty.registers)

    const redone = gameStateReducer(undone, { type: 'redo' })
    expect(redone.registers).toEqual(placed.registers)
  })

  it('does nothing when there is no history to undo or redo', () => {
    const state = programmingState()

    expect(gameStateReducer(state, { type: 'undo' })).toBe(state)
    expect(gameStateReducer(state, { type: 'redo' })).toBe(state)
  })

  it('clears the redo history once a new action follows an undo', () => {
    let state = programmingState()
    state = gameStateReducer(state, { type: 'place', cardId: firstCard.id, registerIndex: 0 })
    state = gameStateReducer(state, { type: 'undo' })
    state = gameStateReducer(state, { type: 'place', cardId: secondCard.id, registerIndex: 1 })

    expect(gameStateReducer(state, { type: 'redo' })).toBe(state)
  })

  it('clears every register at once, and the clear can be undone', () => {
    let state = programmingState()
    state = gameStateReducer(state, { type: 'place', cardId: firstCard.id, registerIndex: 0 })
    state = gameStateReducer(state, { type: 'place', cardId: secondCard.id, registerIndex: 1 })
    const filled = state

    const cleared = gameStateReducer(state, { type: 'clear' })
    expect(cleared.registers).toEqual(emptyRegisters)
    expect(gameStateReducer(cleared, { type: 'undo' }).registers).toEqual(filled.registers)
    expect(gameStateReducer(cleared, { type: 'clear' })).toBe(cleared)
  })
})

describe('client game state', () => {
  it('ignores private hands before joining', () => {
    const state = createClientGameState()
    expect(gameStateReducer(state, { type: 'cards.dealt', payload: hand })).toBe(state)
  })

  it('keeps programming locked until joined', () => {
    let state = createClientGameState()
    expect(state.assignment).toBeNull()
    expect(state.phase).toBeNull()
    expect(canProgram(state)).toBe(false)
    state = gameStateReducer(state, { type: 'place', cardId: cards[0].id, registerIndex: 0 })
    expect(state.registers).toEqual(emptyRegisters)
    expect(createSubmission(state)).toBeNull()

    state = gameStateReducer(state, { type: 'joined', result })
    expect(state.board).not.toBeNull()
    expect(state.playback.robots).toMatchObject(publicState.robots)
    expect(canProgram(state)).toBe(true)
  })

  it('requires an assignment even with a hand and a selected program', () => {
    const state = { ...selectProgram(), assignment: null }
    expect(canProgram(state)).toBe(false)
    expect(createSubmission(state)).toBeNull()
    expect(gameStateReducer(state, { type: 'cards.dealt', payload: hand })).toBe(state)
  })

  it('requires a dealt hand and disables editing when execution starts', () => {
    let state = gameStateReducer(createClientGameState(), {
      type: 'joined', result: { ...result, hand: [] },
    })
    expect(canProgram(state)).toBe(false)

    state = gameStateReducer(state, { type: 'cards.dealt', payload: hand })
    state = selectProgram(state)
    const registers = state.registers
    for (const invalidAction of [
      { ...actions[0], gameId: 'another-game' },
      { ...actions[0], robotId: 'unknown-robot' },
    ]) {
      state = gameStateReducer(state, { type: 'robot.actionResolved', payload: invalidAction })
      expect(canProgram(state)).toBe(true)
      expect(state.playback.active).toBeNull()
      expect(state.registers).toEqual(registers)
    }
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: actions[0] })

    expect(canProgram(state)).toBe(false)
    expect(createSubmission(state)).toBeNull()
    state = gameStateReducer(state, { type: 'remove', registerIndex: 0 })
    expect(state.registers).toEqual(registers)
  })

  it('rejects Again in the first register during editing and submission', () => {
    const again: ProgramCard = { ...firstCard, instruction: 'AGAIN' }
    const state = { ...programmingState(), hand: [again, ...cards.slice(1)] }
    const rejected = gameStateReducer(state, { type: 'place', cardId: again.id, registerIndex: 0 })
    expect(rejected.error).toBe('Again needs a previous register.')
    expect(placeCard(state.registers, again, 0)).toBe(state.registers)

    const valid = [secondCard, again, ...cards.slice(2, 5)]
    expect(moveCard(valid, 1, 0)).toBe(valid)
    expect(moveCard(valid, 0, 1)).toBe(valid)
    expect(isSubmittableProgram(valid)).toBe(true)
    expect(createSubmission({ ...state, registers: valid })?.cardIds).toEqual(valid.map(({ id }) => id))

    const invalid = [again, secondCard, ...cards.slice(2, 5)]
    expect(isSubmittableProgram(invalid)).toBe(false)
    expect(createSubmission({ ...state, registers: invalid })).toBeNull()
  })

  it('only places cards from the hand and needs five selected cards to submit', () => {
    let state = programmingState()
    state = gameStateReducer(state, {
      type: 'place',
      cardId: '10000000-0000-4000-8000-000000000099',
      registerIndex: 0,
    })
    expect(state.registers).toEqual(emptyRegisters)
    expect(createSubmission(state)).toBeNull()

    for (const [registerIndex, cardId] of selectedCardIds.entries()) {
      expect(createSubmission(state)).toBeNull()
      state = gameStateReducer(state, { type: 'place', cardId, registerIndex })
    }
    expect(createSubmission(state)).toEqual({ cardIds: selectedCardIds })

    state = gameStateReducer(state, { type: 'remove', registerIndex: 2 })
    expect(createSubmission(state)).toBeNull()
    state = gameStateReducer(state, { type: 'place', cardId: cards[5].id, registerIndex: 2 })
    expect(createSubmission(state)?.cardIds).toEqual([
      selectedCardIds[0],
      selectedCardIds[1],
      cards[5].id,
      selectedCardIds[3],
      selectedCardIds[4],
    ])
  })

  it('does not erase a selected program when the same hand is dealt again', () => {
    const state = selectProgram()
    const submission = createSubmission(state)

    const duplicate = gameStateReducer(state, {
      type: 'cards.dealt',
      payload: hand,
    })

    expect(duplicate.registers).toEqual(state.registers)
    expect(createSubmission(duplicate)).toEqual(submission)
  })

  it('freezes edits and duplicate submissions from send through acceptance', () => {
    let state = selectProgram()
    const registers = state.registers
    const handVersion = state.handVersion
    state = gameStateReducer(state, { type: 'submit' })

    expect(canProgram(state)).toBe(false)
    expect(createSubmission(state)).toBeNull()
    state = gameStateReducer(state, { type: 'remove', registerIndex: 0 })
    state = gameStateReducer(state, { type: 'place', cardId: cards[5].id, registerIndex: 0 })
    state = gameStateReducer(state, { type: 'submit' })
    expect(state.registers).toEqual(registers)
    expect(createSubmission(state)).toBeNull()

    state = gameStateReducer(state, {
      type: 'result',
      result: { outcome: 'ACCEPTED' },
      handVersion,
    })
    expect(canProgram(state)).toBe(false)
    expect(createSubmission(state)).toBeNull()
    expect(state.registers).toEqual(registers)
  })

  it('preserves a rejected selection and allows it to be retried', () => {
    let state = selectProgram()
    const submission = createSubmission(state)
    state = gameStateReducer(state, { type: 'submit' })
    state = gameStateReducer(state, {
      type: 'result',
      result: { outcome: 'INVALID_PROGRAM' },
      handVersion: state.handVersion,
    })

    expect(canProgram(state)).toBe(true)
    expect(createSubmission(state)).toEqual(submission)
    state = gameStateReducer(state, { type: 'submit' })
    expect(canProgram(state)).toBe(false)
    expect(createSubmission(state)).toBeNull()
  })

  it('shows the game-paused message on a paused rejection', () => {
    let state = selectProgram()
    const submission = createSubmission(state)
    state = gameStateReducer(state, { type: 'submit' })
    state = gameStateReducer(state, {
      type: 'result',
      result: { outcome: 'GAME_PAUSED' },
      handVersion: state.handVersion,
    })

    expect(state.submission).toBe('idle')
    expect(state.error).toBe('Game paused. Your program was not submitted — try again once reconnected.')
    expect(createSubmission(state)).toEqual(submission)
  })

  it('treats an already-submitted rejection as accepted', () => {
    let state = selectProgram()
    state = gameStateReducer(state, { type: 'submit' })
    state = gameStateReducer(state, {
      type: 'result',
      result: { outcome: 'ALREADY_SUBMITTED' },
      handVersion: state.handVersion,
    })

    expect(state.submission).toBe('accepted')
    expect(state.error).toBeNull()
    expect(canProgram(state)).toBe(false)
  })

  it('shows the wrong-phase message when the round already moved on', () => {
    let state = selectProgram()
    const submission = createSubmission(state)
    state = gameStateReducer(state, { type: 'submit' })
    state = gameStateReducer(state, {
      type: 'result',
      result: { outcome: 'WRONG_PHASE' },
      handVersion: state.handVersion,
    })

    expect(state.submission).toBe('idle')
    expect(state.error).toBe('The round already moved on before your submission arrived.')
    expect(createSubmission(state)).toEqual(submission)
  })

  it('preserves an unacknowledged selection without allowing a duplicate resend', () => {
    let state = selectProgram()
    const registers = state.registers
    state = gameStateReducer(state, { type: 'submit' })
    state = gameStateReducer(state, {
      type: 'submission-unknown',
      handVersion: state.handVersion,
    })
    expect(state.submission).toBe('uncertain')

    expect(canProgram(state)).toBe(false)
    expect(createSubmission(state)).toBeNull()
    expect(state.registers).toEqual(registers)
    state = gameStateReducer(state, { type: 'remove', registerIndex: 0 })
    state = gameStateReducer(state, { type: 'submit' })
    expect(state.registers).toEqual(registers)
    expect(createSubmission(state)).toBeNull()
  })

  it('ignores old acknowledgements without locking or unlocking the next hand', () => {
    let state = selectProgram()
    const previousVersion = state.handVersion
    state = gameStateReducer(state, { type: 'submit' })
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: actions[0] })
    state = gameStateReducer(state, { type: 'complete' })
    state = gameStateReducer(state, { type: 'cards.dealt', payload: hand })

    expect(state.registers).toEqual(emptyRegisters)
    expect(canProgram(state)).toBe(true)
    state = gameStateReducer(state, {
      type: 'result',
      result: { outcome: 'ACCEPTED' },
      handVersion: previousVersion,
    })
    state = gameStateReducer(state, {
      type: 'submission-unknown',
      handVersion: previousVersion,
    })
    expect(canProgram(state)).toBe(true)

    state = selectProgram(state)
    const submission = createSubmission(state)
    expect(submission).toEqual({ cardIds: selectedCardIds })
    state = gameStateReducer(state, { type: 'submit' })
    state = gameStateReducer(state, {
      type: 'result',
      result: { outcome: 'INVALID_PROGRAM' },
      handVersion: previousVersion,
    })
    expect(canProgram(state)).toBe(false)
    expect(createSubmission(state)).toBeNull()

    state = gameStateReducer(state, {
      type: 'result',
      result: { outcome: 'INVALID_PROGRAM' },
      handVersion: state.handVersion,
    })
    expect(createSubmission(state)).toEqual(submission)
  })

  it('displays all five burst actions before unlocking the next programming hand', () => {
    let state = selectProgram()
    expect(state.playback.robots.find((robot) => robot.robotId === robotId)?.position)
      .toEqual(publicState.robots[0].position)
    state = gameStateReducer(state, { type: 'submit' })
    const registers = state.registers
    for (const action of actions) {
      state = gameStateReducer(state, { type: 'robot.actionResolved', payload: action })
    }

    state = gameStateReducer(state, { type: 'cards.dealt', payload: hand })
    expect(state.registers).toEqual(registers)

    const displayedAngles = [0, -90, -90, -180, -180]
    for (const [index, action] of actions.entries()) {
      expect(state.playback.active).toMatchObject(action)
      expect(state.playback.revealingRegister).toBe(true)
      expect(state.playback.robots.find((robot) => robot.robotId === robotId)?.position)
        .toEqual(actions[index - 1]?.position ?? publicState.robots[0].position)
      state = gameStateReducer(state, { type: 'advance' })
      expect(state.playback.robots.find((robot) => robot.robotId === robotId))
        .toMatchObject({ position: action.position, angle: displayedAngles[index] })
      expect(state.playback.robots.find((robot) => robot.robotId === stationaryRobotId)?.position)
        .toEqual(publicState.robots[1].position)
      expect(canProgram(state)).toBe(false)
      expect(createSubmission(state)).toBeNull()
      state = gameStateReducer(state, { type: 'place', cardId: cards[0].id, registerIndex: 0 })
      expect(state.registers).toEqual(registers)
      state = gameStateReducer(state, { type: 'complete' })
    }

    expect(canProgram(state)).toBe(true)
    state = selectProgram(state)
    expect(createSubmission(state)).toEqual({ cardIds: selectedCardIds })
    expect(state.playback.robots.find((robot) => robot.robotId === robotId)?.position)
      .toEqual(actions[4].position)
  })

  it('replaces old cards with the next hand only after playback finishes', () => {
    const nextCards: readonly Card[] = cards.map((card) => ({
      id: card.id.replace('10000000', '20000000'),
      instruction: card.instruction === 'MOVE_1' ? 'TURN_LEFT' : 'MOVE_1',
    }))
    let state = selectProgram()
    const previousRegisters = state.registers

    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: actions[0] })
    state = gameStateReducer(state, { type: 'cards.dealt', payload: { ...hand, cards: nextCards } })
    state = gameStateReducer(state, { type: 'cards.dealt', payload: hand })

    expect(state.registers).toEqual(previousRegisters)
    expect(canProgram(state)).toBe(false)

    state = gameStateReducer(state, { type: 'complete' })
    expect(state.hand).toEqual(nextCards)
    expect(state.registers).toEqual(emptyRegisters)
    expect(canProgram(state)).toBe(true)

    state = gameStateReducer(state, { type: 'place', cardId: cards[0].id, registerIndex: 0 })
    expect(state.registers).toEqual(emptyRegisters)

    for (const [registerIndex, card] of nextCards.slice(0, 5).entries()) {
      state = gameStateReducer(state, { type: 'place', cardId: card.id, registerIndex })
    }
    expect(state.registers.slice(0, 5)).toEqual(nextCards.slice(0, 5))
    state = gameStateReducer(state, { type: 'cards.dealt', payload: { ...hand, cards: nextCards } })
    expect(state.registers.slice(0, 5)).toEqual(nextCards.slice(0, 5))
    expect(createSubmission(state)?.cardIds).toEqual(nextCards.slice(0, 5).map((card) => card.id))
  })

  it('requires the matching private hand after playback finishes', () => {
    let state = selectProgram()
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: actions[0] })
    state = gameStateReducer(state, { type: 'complete' })
    expect(canProgram(state)).toBe(false)
    expect(createSubmission(state)).toBeNull()
    for (const invalidHand of [
      { ...hand, playerId: publicState.robots[1].playerId },
      { ...hand, gameId: 'another-game' },
    ]) {
      expect(gameStateReducer(state, { type: 'cards.dealt', payload: invalidHand })).toBe(state)
    }
    state = gameStateReducer(state, { type: 'cards.dealt', payload: hand })
    expect(canProgram(state)).toBe(true)
    expect(state.registers).toEqual(emptyRegisters)
    expect(gameStateReducer(state, { type: 'cards.dealt', payload: hand })).toBe(state)
  })

  it('buffers the next hand until both robots in the same register have played', () => {
    let state = selectProgram()
    const registers = state.registers
    const first = actions[0]
    const second: RobotActionResolved = {
      ...first, robotId: stationaryRobotId, playerId: publicState.robots[1].playerId,
      position: { coordinate: { x: 3, y: 4 }, orientation: 'WEST' },
    }
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: first })
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: second })
    state = gameStateReducer(state, { type: 'cards.dealt', payload: hand })
    expect(canProgram(state)).toBe(false)
    expect(state.registers).toEqual(registers)
    state = gameStateReducer(state, { type: 'complete' })
    expect(state.playback.active).toMatchObject(second)
    expect(state.playback.robots[0].position).toEqual(first.position)
    expect(state.playback.robots[1].position).toEqual(second.position)
    expect(canProgram(state)).toBe(false)
    expect(state.registers).toEqual(registers)
    state = gameStateReducer(state, { type: 'complete' })
    expect(canProgram(state)).toBe(true)
    expect(state.registers).toEqual(emptyRegisters)
  })

  it.each(['idle', 'pending'] as const)('preserves the game and locks editing on connection loss with submission %s', (submission) => {
    const selected = selectProgram()
    const before = submission === 'pending'
      ? gameStateReducer(selected, { type: 'submit' })
      : selected
    let state = gameStateReducer(before, { type: 'disconnected' })

    expect(state).toEqual({
      ...before,
      connected: false,
      error: 'Connection lost. Reconnecting… Your program was not resent.',
    })
    expect(canProgram(state)).toBe(false)
    expect(createSubmission(state)).toBeNull()
    state = gameStateReducer(state, { type: 'remove', registerIndex: 0 })
    state = gameStateReducer(state, { type: 'place', cardId: cards[5].id, registerIndex: 0 })
    state = gameStateReducer(state, { type: 'submit' })
    expect(state.registers).toEqual(before.registers)
    expect(state.submission).toBe(submission)
    expect(createSubmission(state)).toBeNull()
  })

  it('initializes a fresh connected game after disconnect', () => {
    const disconnected = gameStateReducer(selectProgram(), { type: 'disconnected' })
    const state = gameStateReducer(disconnected, { type: 'joined', result })

    expect(state.connected).toBe(true)
    expect(state.error).toBeNull()
    expect(state.registers).toEqual(emptyRegisters)
    expect(canProgram(state)).toBe(true)
  })

  it('highlights registers in order when all five results arrive in a burst', () => {
    let state = selectProgram()
    const program = state.registers
    for (const action of actions) state = gameStateReducer(state, { type: 'robot.actionResolved', payload: action })
    state = gameStateReducer(state, { type: 'cards.dealt', payload: hand })

    for (const [index, action] of actions.entries()) {
      expect(state.playback.active).toMatchObject(action)
      expect(state.playback.active).toMatchObject({ registerIndex: index })
      expect(state.playbackProgram).toEqual(program)
      expect(canProgram(state)).toBe(false)
      state = gameStateReducer(state, { type: 'complete' })
    }

    expect(state.playback.active).toBeNull()
    expect(state.playbackProgram).toBeNull()
    expect(state.registers).toEqual(emptyRegisters)
    expect(canProgram(state)).toBe(true)
  })

  it('preserves the executed program across a paused playback queue gap', () => {
    let state = selectProgram()
    const program = state.registers
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: actions[0] })
    state = gameStateReducer(state, {
      type: 'game.playerConnectionChanged',
      payload: {
        gameId: publicState.gameId,
        playerId: publicState.players[1].playerId,
        connected: false,
        paused: true,
      },
    })
    state = gameStateReducer(state, { type: 'complete' })
    expect(state.playbackProgram).toEqual(program)
    expect(state.registers).toEqual(program)

    state = gameStateReducer(state, {
      type: 'game.playerConnectionChanged',
      payload: {
        gameId: publicState.gameId,
        playerId: publicState.players[1].playerId,
        connected: true,
        paused: false,
      },
    })
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: actions[1] })
    expect(state.playbackProgram).toEqual(program)
    expect(state.registers).toEqual(program)
    state = gameStateReducer(state, { type: 'complete' })
    expect(state.playbackProgram).toEqual(program)

    state = gameStateReducer(state, { type: 'cards.dealt', payload: hand })
    expect(state.playbackProgram).toBeNull()
    expect(state.registers).toEqual(emptyRegisters)
  })

  it('restores a recovered connection', () => {
    const before = gameStateReducer(selectProgram(), { type: 'submit' })
    const disconnected = gameStateReducer(before, { type: 'disconnected' })
    const state = gameStateReducer(disconnected, { type: 'reconnected' })

    expect(state).toEqual({ ...disconnected, connected: true, error: null })
    expect(canProgram(state)).toBe(false)
  })

  it('reports a recognized connect error in place of the generic disconnect message', () => {
    const disconnected = gameStateReducer(selectProgram(), { type: 'disconnected' })
    const state = gameStateReducer(disconnected, {
      type: 'connect-error', message: 'USER_ALREADY_IN_GAME',
    })

    expect(state).toEqual({ ...disconnected, error: USER_ALREADY_IN_GAME_MESSAGE })
  })

  it('ignores an unrecognized connect error and reports generic disconnect message', () => {
    const disconnected = gameStateReducer(selectProgram(), { type: 'disconnected' })
    const state = gameStateReducer(disconnected, {
      type: 'connect-error', message: 'transport error',
    })

    expect(state).toEqual(disconnected)
  })

  it('locks programming while paused and unlocks once every player reconnects', () => {
    const state = programmingState()
    const otherPlayerId = publicState.players[1].playerId
    expect(canProgram(state)).toBe(true)

    const paused = gameStateReducer(state, {
      type: 'game.playerConnectionChanged',
      payload: { gameId: publicState.gameId, playerId: otherPlayerId, connected: false, paused: true },
    })
    expect(paused.paused).toBe(true)
    expect(paused.players.find((player) => player.playerId === otherPlayerId)?.connected).toBe(false)
    expect(canProgram(paused)).toBe(false)

    const resumed = gameStateReducer(paused, {
      type: 'game.playerConnectionChanged',
      payload: { gameId: publicState.gameId, playerId: otherPlayerId, connected: true, paused: false },
    })
    expect(resumed.paused).toBe(false)
    expect(canProgram(resumed)).toBe(true)
  })

  it('disables programming and shows an error once the game aborts', () => {
    const state = selectProgram()
    expect(canProgram(state)).toBe(true)

    const aborted = gameStateReducer(state, { type: 'game.aborted', payload: { gameId: publicState.gameId } })
    expect(aborted.aborted).toBe(true)
    expect(aborted.error).toBe('This game has encountered an error and cannot continue.')
    expect(canProgram(aborted)).toBe(false)
  })
})

describe('pit playback', () => {
  const pitState: PublicGameState = {
    ...publicState,
    checkpointCount: 2,
    board: { ...publicState.board, tiles: publicState.board.tiles.map((tile) =>
      tile.position.x === 2 && tile.position.y === 1 ? { ...tile, type: 'PIT' as const } : tile) },
  }
  const joined = () => gameStateReducer(createClientGameState(), {
    type: 'joined', result: { ...result, state: pitState },
  })
  const fall: RobotActionResolved = {
    ...actions[0],
    instruction: 'MOVE_2', resolvedInstruction: 'MOVE_2', position: { coordinate: { x: 0, y: 4 }, orientation: 'NORTH' },
    reboots: [{ robotId: actions[0].robotId, fellAt: { x: 2, y: 1 }, landedAt: { x: 0, y: 4 } }],
  }

  const progress = (playerId: string) => ({ type: 'environment.stepResolved' as const, payload: {
    gameId: publicState.gameId, kind: 'CHECKPOINTS' as const,
    checkpointProgress: [{ playerId, lastCheckpoint: 1 }],
  } })
  const lastCheckpoint = (state: ClientGameState, playerId: string) =>
    state.playback.checkpoints.get(playerId) ?? 0

  it('runs the pit sequence before the action completes', () => {
    let state = gameStateReducer(joined(), { type: 'robot.actionResolved', payload: fall })
    expect(state.playback.robots[0].position).toEqual(pitState.robots[0].position)
    state = gameStateReducer(state, { type: 'advance' })
    expect(state.playback.robots[0]).toMatchObject({ phase: 'pit-enter', position: { coordinate: { x: 2, y: 1 } } })
    state = gameStateReducer(state, progress(result.assignment.playerId))
    state = gameStateReducer(state, { type: 'advance' })
    expect(state.playback.robots[0].phase).toBe('pit-fall')
    state = gameStateReducer(state, { type: 'advance' })
    expect(state.playback.robots[0]).toMatchObject({ phase: 'pit-respawn', position: fall.position })
    expect(lastCheckpoint(state, result.assignment.playerId)).toBe(0)
    state = gameStateReducer(state, { type: 'advance' })
    expect(state.playback.active).toBeNull()
    expect(lastCheckpoint(state, result.assignment.playerId)).toBe(1)
  })

  it('shows a laser step without touching checkpoints', () => {
    const beams = [{
      origin: { x: 1, y: 0 }, orientation: 'EAST', strength: 2, cells: 3, end: 'EDGE',
    }] as const
    let state = gameStateReducer(joined(), {
      type: 'environment.stepResolved', payload: { gameId: publicState.gameId, kind: 'LASERS', beams },
    })
    expect(state.playback.active).toEqual({ gameId: publicState.gameId, kind: 'LASERS', beams })
    state = gameStateReducer(state, { type: 'advance' })
    expect(state.playback.active).toBeNull()
    expect(lastCheckpoint(state, result.assignment.playerId)).toBe(0)
  })

  it('goes straight to the final position with reduced motion', () => {
    const state = gameStateReducer(joined(), { type: 'robot.actionResolved', payload: fall, reducedMotion: true })
    expect(state.playback.robots[0].phase).toBeUndefined()
    expect(state.playback.robots[0].position).toEqual(fall.position)
    expect(gameStateReducer(state, { type: 'advance' }).playback.active).toBeNull()
  })

  it('plays the next robot and still holds its progress when the falling player leaves', () => {
    const second = publicState.players[1].playerId
    const turn: RobotActionResolved = {
      ...actions[1], playerId: second, robotId: stationaryRobotId,
      position: { coordinate: { x: 4, y: 4 }, orientation: 'NORTH' },
    }
    let state = gameStateReducer(joined(), { type: 'robot.actionResolved', payload: fall })
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: turn })
    state = gameStateReducer(state, progress(second))
    state = gameStateReducer(state, { type: 'advance' })
    state = gameStateReducer(state, { type: 'advance' })
    expect(state.playback.robots[0].phase).toBe('pit-fall')

    state = gameStateReducer(state, { type: 'game.playerLeft', payload: {
      gameId: publicState.gameId, playerId: result.assignment.playerId, robotId,
    } })
    expect(state.playback.robots.map((robot) => [robot.robotId, robot.phase])).toEqual([[stationaryRobotId, undefined]])
    expect(state.playback.active).toMatchObject(turn)
    expect(lastCheckpoint(state, second)).toBe(0)

    state = gameStateReducer(state, { type: 'advance' })
    state = gameStateReducer(state, { type: 'advance' })
    expect(state.playback.active).toBeNull()
    expect(lastCheckpoint(state, second)).toBe(1)
  })

  it('drops the fall and its held progress when a fresh game takes over', () => {
    let state = gameStateReducer(joined(), { type: 'robot.actionResolved', payload: fall })
    state = gameStateReducer(state, progress(result.assignment.playerId))
    state = gameStateReducer(state, { type: 'advance' })
    state = gameStateReducer(state, { type: 'advance' })
    expect(state.playback.robots[0].phase).toBe('pit-fall')

    state = createClientGameState()
    expect(state.playback.active).toBeNull()
    expect(state.playback.robots).toEqual([])
    expect(gameStateReducer(state, { type: 'advance' }).playback.active).toBeNull()

    state = gameStateReducer(gameStateReducer(state, { type: 'joined', result: { ...result, state: pitState } }),
      { type: 'robot.actionResolved', payload: fall })
    state = gameStateReducer(state, { type: 'advance' })
    expect(state.playback.robots[0].phase).toBe('pit-enter')
    for (let phase = 0; phase < 3; phase++) state = gameStateReducer(state, { type: 'advance' })
    expect(state.playback.active).toBeNull()
    expect(lastCheckpoint(state, result.assignment.playerId)).toBe(0)
  })
})

describe('energy', () => {
  const first = publicState.players[0].playerId
  const second = publicState.players[1].playerId
  const energyState: PublicGameState = {
    ...publicState,
    players: [{ ...publicState.players[0], energy: 3 }, publicState.players[1]],
    board: { ...publicState.board, tiles: publicState.board.tiles.map((tile) =>
      tile.position.x === 2 && tile.position.y === 2 ? { position: tile.position, type: 'ENERGY' as const, energyCube: true } : tile) },
  }
  const joined = () => gameStateReducer(createClientGameState(), { type: 'joined', result: { ...result, state: energyState } })
  const collected = (energyCollected: Extract<EnvironmentStepResolved, { kind: 'ENERGY' }>['energyCollected']) => ({
    type: 'environment.stepResolved' as const, payload: { gameId: publicState.gameId, kind: 'ENERGY' as const, energyCollected },
  })

  it('starts from the energy and cubes the server reported on joining', () => {
    const state = joined()

    expect(state.playback.energy).toEqual(new Map([[first, 3], [second, 0]]))
    expect(state.playback.takenEnergyCubes).toEqual(new Set())
    expect(state.board?.cells.find(({ x, y }) => x === 2 && y === 2)).toMatchObject({ energyTile: true, energyCube: true })
  })

  it('takes the cube and updates the total only once the robot has arrived', () => {
    let state = gameStateReducer(joined(), { type: 'robot.actionResolved', payload: actions[0] })
    state = gameStateReducer(state, collected([{ playerId: first, position: { x: 2, y: 2 }, source: 'TILE', energy: 4 }]))
    expect(state.playback.energy.get(first)).toBe(3)
    expect(state.playback.takenEnergyCubes.has('2,2')).toBe(false)

    state = gameStateReducer(state, { type: 'complete' })

    expect(state.playback.energy.get(first)).toBe(4)
    expect(state.playback.takenEnergyCubes).toEqual(new Set(['2,2']))
  })

  it('leaves the board alone for a cube taken from the bank', () => {
    const state = gameStateReducer(joined(), collected([{ playerId: second, position: { x: 2, y: 2 }, source: 'BANK', energy: 1 }]))

    expect(state.playback.energy.get(second)).toBe(1)
    expect(state.playback.takenEnergyCubes).toEqual(new Set())
  })

  it('ignores energy for unknown players and impossible totals', () => {
    const state = gameStateReducer(joined(), collected([
      { playerId: 'stranger', position: { x: 2, y: 2 }, source: 'TILE', energy: 1 },
      { playerId: second, position: { x: 2, y: 2 }, source: 'TILE', energy: -1 },
    ]))

    expect(state.playback.energy).toEqual(new Map([[first, 3], [second, 0]]))
    expect(state.playback.takenEnergyCubes).toEqual(new Set())
  })

  it('shows the energy a Power Up gave as its card plays', () => {
    const powerUp: RobotActionResolved = {
      ...actions[0], instruction: 'POWER_UP', resolvedInstruction: 'POWER_UP',
      position: publicState.robots[0].position, energy: 4,
    }
    let state = gameStateReducer(joined(), { type: 'robot.actionResolved', payload: actions[0] })
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: { ...powerUp, registerIndex: 1 } })
    expect(state.playback.energy.get(first)).toBe(3)

    state = gameStateReducer(state, { type: 'complete' })

    expect(state.playback.energy.get(first)).toBe(4)
  })

  it('ignores an impossible Power Up total', () => {
    const state = gameStateReducer(joined(), { type: 'robot.actionResolved', payload: { ...actions[0], energy: 1.5 } })

    expect(state.playback.energy.get(first)).toBe(3)
    expect(state.playback.active).not.toHaveProperty('energy')
  })

  it('shows opponents their energy', () => {
    const state = gameStateReducer(joined(), collected([{ playerId: second, position: { x: 2, y: 2 }, source: 'TILE', energy: 1 }]))

    expect(getOtherPlayers(state).map(({ playerId, energy }) => [playerId, energy])).toEqual([[second, 1]])
  })
})

describe('upgrades', () => {
  const first = publicState.players[0].playerId
  const second = publicState.players[1].playerId
  const recharge = { cardId: '60000000-0000-4000-8000-000000000001', upgrade: 'RECHARGE', kind: 'TEMPORARY', cost: 0 } as const
  const hoverUnit = { cardId: '60000000-0000-4000-8000-000000000002', upgrade: 'HOVER_UNIT', kind: 'PERMANENT', cost: 1 } as const
  const upgradeState: PublicGameState = {
    ...publicState,
    players: [
      { ...publicState.players[0], energy: 1, upgrades: [recharge, hoverUnit] },
      { ...publicState.players[1], upgrades: [hoverUnit] },
    ],
  }
  const joined = (state: PublicGameState = upgradeState) =>
    gameStateReducer(createClientGameState(), { type: 'joined', result: { ...result, state } })
  const used = (energy = 4, playerId = first, gameId = publicState.gameId) =>
    ({ type: 'upgrade.used' as const, payload: { gameId, playerId, card: recharge, energy } })

  it('keeps every player\'s upgrades from the game state', () => {
    const state = joined()

    expect(state.players.map(({ upgrades }) => upgrades)).toEqual([[recharge, hoverUnit], [hoverUnit]])
    expect(getOtherPlayers(state).map(({ upgrades }) => upgrades)).toEqual([[hoverUnit]])
  })

  it('removes a used Recharge and shows the new energy at once when nothing is playing', () => {
    const state = gameStateReducer(joined(), used())

    expect(state.players[0].upgrades).toEqual([hoverUnit])
    expect(state.playback.energy.get(first)).toBe(4)
    expect(state.playback.active).toBeNull()
  })

  it('shows a Recharge after the actions that were already playing', () => {
    const powerUp: RobotActionResolved = {
      ...actions[0], instruction: 'POWER_UP', resolvedInstruction: 'POWER_UP',
      position: publicState.robots[0].position, energy: 2, registerIndex: 1,
    }
    let state = gameStateReducer(joined(), { type: 'robot.actionResolved', payload: actions[0] })
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: powerUp })
    // The Recharge happened on the server after the Power Up, so its total comes last.
    state = gameStateReducer(state, used(5))
    expect(state.playback.energy.get(first)).toBe(1)

    state = gameStateReducer(state, { type: 'complete' })
    state = gameStateReducer(state, { type: 'complete' })

    expect(state.playback.energy.get(first)).toBe(5)
    expect(state.playback.active).toBeNull()
  })

  it('ignores a Recharge from another game, an unknown player or an impossible total', () => {
    const before = joined()
    for (const event of [used(4, first, 'another-game'), used(4, 'stranger'), used(-1), used(1.5)]) {
      expect(gameStateReducer(before, event)).toBe(before)
    }
  })

  it('keeps the open shop from the game state and replaces it when it changes', () => {
    const shop = { cards: [recharge], buyerId: first }
    let state = joined({ ...upgradeState, upgradeShop: shop })
    expect(state.upgradeShop).toEqual(shop)

    state = gameStateReducer(state, { type: 'upgrade.shopChanged', payload: { gameId: publicState.gameId, shop: { cards: [], buyerId: null } } })
    expect(state.upgradeShop).toEqual({ cards: [], buyerId: null })

    const ignored = gameStateReducer(state, { type: 'upgrade.shopChanged', payload: { gameId: 'another-game', shop } })
    expect(ignored).toBe(state)
  })

  it('gives a bought upgrade to its buyer and shows the energy left', () => {
    const bought = { cardId: '60000000-0000-4000-8000-000000000003', upgrade: 'RECHARGE', kind: 'TEMPORARY', cost: 0 } as const
    const payload = { gameId: publicState.gameId, playerId: second, card: bought, energy: 0 }

    const state = gameStateReducer(joined(), { type: 'upgrade.bought', payload })

    expect(state.players[1].upgrades).toEqual([hoverUnit, bought])
    expect(state.playback.energy.get(second)).toBe(0)
    // The same purchase arriving twice is not counted twice.
    expect(gameStateReducer(state, { type: 'upgrade.bought', payload }).players[1].upgrades).toHaveLength(2)
    expect(gameStateReducer(state, { type: 'upgrade.bought', payload: { ...payload, energy: -1 } })).toBe(state)
  })

  it('allows upgrades while programming or executing, but not while paused or over', () => {
    const state = joined()
    expect(canUseUpgrades(state)).toBe(true)
    expect(canUseUpgrades({ ...state, phase: 'EXECUTING' })).toBe(true)
    expect(canUseUpgrades({ ...state, paused: true })).toBe(false)
    expect(canUseUpgrades({ ...state, connected: false })).toBe(false)
    expect(canUseUpgrades({ ...state, winner: { playerId: second, username: 'Second' } })).toBe(false)
  })
})

describe('winning', () => {
  const won = { gameId: publicState.gameId, playerId: result.assignment.playerId, username: 'First' }
  const winner = { playerId: won.playerId, username: won.username }

  it('records the winner from its own game and disables programming', () => {
    const state = gameStateReducer(programmingState(), { type: 'game.won', payload: won })
    expect(state.winner).toEqual(winner)
    expect(canProgram(state)).toBe(false)
    expect(gameStateReducer(state, { type: 'place', cardId: cards[0].id, registerIndex: 0 })).toBe(state)
  })

  it('ignores other games and a second announcement', () => {
    const state = programmingState()
    expect(gameStateReducer(state, { type: 'game.won', payload: { ...won, gameId: 'another-game' } })).toBe(state)
    const first = gameStateReducer(state, { type: 'game.won', payload: won })
    const other = { ...won, playerId: publicState.players[1].playerId, username: 'Second' }
    expect(gameStateReducer(first, { type: 'game.won', payload: other })).toBe(first)
  })

  it('keeps queued playback running after the announcement', () => {
    let state = selectProgram()
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: actions[0] })
    state = gameStateReducer(state, { type: 'game.won', payload: won })
    expect(state.winner).toEqual(winner)
    expect(state.playback.active).toMatchObject(actions[0])
  })

  it("keeps the winner's name after the winner leaves", () => {
    const state = gameStateReducer(programmingState(), { type: 'game.won', payload: won })
    const departed = gameStateReducer(state, { type: 'game.playerLeft', payload: {
      gameId: won.gameId, playerId: won.playerId, robotId,
    } })
    expect(departed.players.some((player) => player.playerId === won.playerId)).toBe(false)
    expect(departed.winner).toEqual(winner)
  })

  it('restores the winner from a join snapshot, even after the winner has left', () => {
    const remaining = publicState.players.filter((player) => player.playerId !== won.playerId)
    const state = gameStateReducer(createClientGameState(), {
      type: 'joined', result: { ...result, state: { ...publicState, players: remaining, winner } },
    })
    expect(state.winner).toEqual(winner)
    expect(canProgram(state)).toBe(false)
  })
})

describe('final standings', () => {
  const [first, second] = publicState.players
  const third = { ...second, playerId: '50000000-0000-4000-8000-000000000003', username: 'Third' }
  const fourth = { ...second, playerId: '50000000-0000-4000-8000-000000000004', username: 'Fourth' }

  function finishedState(players: typeof publicState.players, winner = first) {
    return gameStateReducer(createClientGameState(), {
      type: 'joined',
      result: {
        ...result,
        state: {
          ...publicState,
          checkpointCount: 3,
          players,
          winner: { playerId: winner.playerId, username: winner.username },
        },
      },
    })
  }

  it('is empty while the game is still running', () => {
    expect(getFinalStandings(programmingState())).toEqual([])
  })

  it('puts the winner first, then ranks by checkpoints with shared places', () => {
    const standings = getFinalStandings(finishedState([
      { ...first, lastCheckpoint: 3 },
      { ...second, lastCheckpoint: 1 },
      { ...third, lastCheckpoint: 2 },
      { ...fourth, lastCheckpoint: 1 },
    ]))
    expect(standings.map(({ username, place }) => [username, place])).toEqual([
      ['First', 1], ['Third', 2], ['Second', 3], ['Fourth', 3],
    ])
    expect(standings[0]).toMatchObject({ isWinner: true, isYou: true, colour: '#A66BE0', left: false })
    expect(standings[2]).toMatchObject({ isWinner: false, isYou: false, colour: '#4DC9C0' })
  })

  it('keeps a winner who has left at the top', () => {
    const standings = getFinalStandings(finishedState([{ ...first, lastCheckpoint: 1 }], second))
    expect(standings.map(({ username, place, left, lastCheckpoint }) => [username, place, left, lastCheckpoint]))
      .toEqual([['Second', 1, true, 3], ['First', 2, false, 1]])
  })
})

describe('membership updates', () => {
  it('applies pushed results for a surviving robot when the acting robot is no longer present', () => {
    const position = { coordinate: { x: 3, y: 4 }, orientation: 'EAST' as const }
    const action = {
      ...actions[0], robotId: 'departed-robot', pushedRobots: [{ robotId: stationaryRobotId, position }],
    }
    const state = gameStateReducer(programmingState(), { type: 'robot.actionResolved', payload: action })

    expect(state.playback.active).toMatchObject(action)
    expect(state.playback.robots.find((robot) => robot.robotId === stationaryRobotId)?.position).toEqual(position)
    expect(state.playback.robots.some((robot) => robot.robotId === 'departed-robot')).toBe(false)
  })

  it('uses server colours across reordered snapshots and departures, including a fresh reconnect', () => {
    const colours = (state: ClientGameState) => Object.fromEntries(
      state.playback.robots.map((robot) => [robot.robotId, robot.colour]),
    )
    const initial = programmingState()
    expect(colours(initial)).toEqual({ [robotId]: '#A66BE0', [stationaryRobotId]: '#4DC9C0' })
    const reordered = gameStateReducer(initial, { type: 'joined', result: {
      ...result, state: { ...publicState, robots: [...publicState.robots].reverse() },
    } })
    expect(colours(reordered)).toEqual(colours(initial))
    const departed = gameStateReducer(reordered, { type: 'game.playerLeft', payload: {
      gameId: publicState.gameId, playerId: publicState.robots[0].playerId, robotId,
    } })
    const reconnected = gameStateReducer(createClientGameState(), { type: 'joined', result: {
      ...result, assignment: { ...result.assignment,
        playerId: publicState.robots[1].playerId, robotId: stationaryRobotId },
      state: { ...publicState,
        players: publicState.players.slice(1), robots: publicState.robots.slice(1) },
    } })
    expect(colours(reconnected)).toEqual(colours(departed))
    expect(colours(reconnected)).toEqual({ [stationaryRobotId]: '#4DC9C0' })
  })

  it('removes a departed robot and its queued actions without disturbing another robot', () => {
    let state = programmingState()
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: actions[0] })
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: { ...actions[0], robotId: stationaryRobotId } })
    const payload = { gameId: publicState.gameId, playerId: publicState.robots[1].playerId, robotId: stationaryRobotId }
    const updated = gameStateReducer(state, { type: 'game.playerLeft', payload })
    expect(updated.players.map((player) => player.playerId)).not.toContain(publicState.robots[1].playerId)
    expect(updated.playback.robots.some((robot) => robot.robotId === stationaryRobotId)).toBe(false)
    expect(updated.playback.pending).toEqual([])
    expect(updated.playback.active).toBe(state.playback.active)
    expect(gameStateReducer(updated, { type: 'game.playerLeft', payload })).toBe(updated)
    expect(gameStateReducer(state, { type: 'game.playerLeft', payload: { ...payload, gameId: 'other' } })).toBe(state)
  })

  it('continues with the next queued action when the active robot leaves', () => {
    let state = programmingState()
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: actions[0] })
    const next = { ...actions[0], robotId: stationaryRobotId, playerId: publicState.robots[1].playerId }
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: next })
    const updated = gameStateReducer(state, { type: 'game.playerLeft', payload: {
      gameId: publicState.gameId, playerId: result.assignment.playerId, robotId,
    } })
    expect(updated.playback.active).toMatchObject(next)
    expect(updated.playback.robots.some((robot) => robot.robotId === robotId)).toBe(false)
  })
})


it('finishes a six-player playback queue when the next round timer starts', () => {
  const players = Array.from({ length: 6 }, (_, index) => ({ ...publicState.players[0], playerId: `player-${index}` }))
  const robots = players.map((player, index) => ({ ...publicState.robots[0], playerId: player.playerId, robotId: `robot-${index}` }))
  let state = gameStateReducer(createClientGameState(), { type: 'joined', result: {
    ...result, assignment: { ...result.assignment, playerId: players[0].playerId, robotId: robots[0].robotId },
    state: { ...publicState, players, robots },
  } })
  for (const action of actions) {
    for (const robot of robots) state = gameStateReducer(state, { type: 'robot.actionResolved', payload: { ...action, robotId: robot.robotId, playerId: robot.playerId } })
  }
  state = gameStateReducer(state, { type: 'cards.dealt', payload: { ...hand, playerId: players[0].playerId } })
  expect(state.playback.pending).toHaveLength(29)
  expect(canProgram(state)).toBe(false)
  state = gameStateReducer(state, { type: 'program.timerChanged', payload: {
    gameId: publicState.gameId, serverTime: 0, timer: { status: 'RUNNING', deadline: 30_000 },
  } })
  expect(state.playback.active).toBeNull()
  expect(state.playback.pending).toHaveLength(0)
  for (const robot of state.playback.robots) expect(robot.position).toEqual(actions[4].position)
  expect(state.pendingHand).toBeNull()
  expect(canProgram(state)).toBe(true)
  const program = [cards[0], cards[1], cards[2], cards[3], cards[4]] as const
  state = gameStateReducer(state, { type: 'program.finalized', payload: {
    gameId: publicState.gameId, playerId: players[0].playerId, reason: 'TIMEOUT', cards: program,
  } })
  state = gameStateReducer(state, { type: 'complete' })
  expect(state.registers).toEqual(program)
  expect(canProgram(state)).toBe(false)
})

describe('upgrade phase', () => {
  const [localPlayer, otherPlayer] = publicState.players
  const upgradeResult: GameInitialization = {
    ...result,
    hand: [],
    state: {
      ...publicState,
      phase: 'UPGRADE',
      players: [localPlayer, { ...otherPlayer, upgradeDone: true }],
    },
  }

  function upgradeState(): ClientGameState {
    return gameStateReducer(createClientGameState(), { type: 'joined', result: upgradeResult })
  }

  it('joins the upgrade phase without a hand and keeps each player done flag', () => {
    const state = upgradeState()
    expect(state.phase).toBe('UPGRADE')
    expect(state.handVersion).toBe(0)
    expect(state.handReady).toBe(false)
    expect(state.playbackProgram).toBeNull()
    expect(state.players.map((player) => player.upgradeDone)).toEqual([false, true])
    expect(canProgram(state)).toBe(false)
    expect(isUpgrading(state)).toBe(true)
    expect(canFinishUpgrade(state)).toBe(true)
  })

  it('counts the round as finished when the upgrade phase opens, once', () => {
    const started = { type: 'upgrade.started', payload: { gameId: publicState.gameId } } as const
    const programming = selectProgram()
    const upgrading = gameStateReducer(programming, started)

    expect(upgrading.currentRound).toBe(programming.currentRound + 1)
    expect(gameStateReducer(upgrading, started).currentRound).toBe(upgrading.currentRound)
  })

  it('turns the round counter over only once the round has finished playing', () => {
    let state = gameStateReducer(selectProgram(), { type: 'robot.actionResolved', payload: actions[0] })
    state = gameStateReducer(state, { type: 'upgrade.started', payload: { gameId: publicState.gameId } })
    expect(getShownRound(state)).toBe(1)

    state = gameStateReducer(state, { type: 'complete' })

    expect(getShownRound(state)).toBe(2)
  })

  it('shows the upgrade screen only after the round has finished playing', () => {
    let state = gameStateReducer(selectProgram(), { type: 'submit' })
    state = gameStateReducer(state, { type: 'result', result: { outcome: 'ACCEPTED' }, handVersion: state.handVersion })
    for (const action of actions) state = gameStateReducer(state, { type: 'robot.actionResolved', payload: action })
    state = gameStateReducer(state, { type: 'upgrade.started', payload: { gameId: publicState.gameId } })

    expect(state.phase).toBe('UPGRADE')
    expect(isUpgrading(state)).toBe(false)
    expect(canFinishUpgrade(state)).toBe(false)
    expect(gameStateReducer(state, { type: 'upgrade-submit' })).toBe(state)

    const timed = gameStateReducer(state, { type: 'program.timerChanged', payload: {
      gameId: publicState.gameId, serverTime: 0, timer: { status: 'RUNNING', deadline: 30_000 },
    } })
    expect(canFinishUpgrade(timed)).toBe(true)

    while (state.playback.active) state = gameStateReducer(state, { type: 'complete' })
    expect(state.phase).toBe('UPGRADE')
    expect(isUpgrading(state)).toBe(true)
    expect(canFinishUpgrade(state)).toBe(true)
    expect(canProgram(state)).toBe(false)
  })

  it('locks Done once the local player is done and programs again after every player is done', () => {
    let state = gameStateReducer(upgradeState(), { type: 'upgrade-submit' })
    expect(state.upgradeRequest).toBe('pending')
    expect(canFinishUpgrade(state)).toBe(false)

    state = gameStateReducer(state, { type: 'upgrade-result', result: { outcome: 'ACCEPTED' } })
    expect(state.upgradeRequest).toBe('idle')
    expect(state.players.find((player) => player.playerId === localPlayer.playerId)?.upgradeDone).toBe(true)
    expect(canFinishUpgrade(state)).toBe(false)
    expect(state.phase).toBe('UPGRADE')

    state = gameStateReducer(state, { type: 'cards.dealt', payload: hand })
    expect(state.phase).toBe('PROGRAMMING')
    expect(state.hand).toEqual(cards)
    expect(state.players.every((player) => !player.upgradeDone)).toBe(true)
    expect(isUpgrading(state)).toBe(false)
    expect(canProgram(state)).toBe(true)
  })

  const opponentAction: RobotActionResolved = {
    gameId: publicState.gameId, playerId: otherPlayer.playerId, registerIndex: 0, pushedRobots: [], reboots: [],
    robotId: stationaryRobotId, instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1',
    position: { coordinate: { x: 4, y: 3 }, orientation: 'EAST' },
  }

  it('clears every player back to the start of a round when the upgrade phase starts', () => {
    let state = gameStateReducer(selectProgram(), { type: 'submit' })
    state = gameStateReducer(state, { type: 'result', result: { outcome: 'ACCEPTED' }, handVersion: state.handVersion })
    for (const player of publicState.players) {
      state = gameStateReducer(state, {
        type: 'program.submitted', payload: { gameId: publicState.gameId, playerId: player.playerId },
      })
    }
    state = gameStateReducer(state, { type: 'robot.actionResolved', payload: opponentAction })
    for (const action of actions.slice(1)) state = gameStateReducer(state, { type: 'robot.actionResolved', payload: action })

    let upgrading = gameStateReducer(state, { type: 'upgrade.started', payload: { gameId: publicState.gameId } })
    // The board reads the animated action's registers, so played cards stay visible until playback ends.
    expect(getOtherPlayers(upgrading)[0].registers[0]).toEqual({ status: 'REVEALED', instruction: 'MOVE_1' })
    upgrading = gameStateReducer(upgrading, { type: 'complete' })
    expect(getOtherPlayers(upgrading)[0].registers[0]).toEqual({ status: 'REVEALED', instruction: 'MOVE_1' })

    while (upgrading.playback.active) upgrading = gameStateReducer(upgrading, { type: 'complete' })
    expect(isUpgrading(upgrading)).toBe(true)
    expect(getOtherPlayers(upgrading)[0].registers[0]).toEqual({ status: 'EMPTY' })
    for (const player of upgrading.players) {
      expect(player.registers).toEqual([
        { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' },
      ])
      expect(player.programSubmitted).toBe(false)
      expect(player.upgradeDone).toBe(false)
    }
  })

  it('leaves a played-out round in the same player state as a reconnect snapshot', () => {
    let played = gameStateReducer(selectProgram(), { type: 'submit' })
    played = gameStateReducer(played, { type: 'result', result: { outcome: 'ACCEPTED' }, handVersion: played.handVersion })
    for (const action of actions) played = gameStateReducer(played, { type: 'robot.actionResolved', payload: action })
    played = gameStateReducer(played, { type: 'upgrade.started', payload: { gameId: publicState.gameId } })
    while (played.playback.active) played = gameStateReducer(played, { type: 'complete' })

    const reconnected = gameStateReducer(createClientGameState(), {
      type: 'joined', result: { ...result, hand: [], state: { ...publicState, phase: 'UPGRADE' } },
    })
    expect(played.players).toEqual(reconnected.players)
  })

  it('marks other players done from the broadcast and clears the flags when the next upgrade starts', () => {
    let state = gameStateReducer(upgradeState(), {
      type: 'upgrade.playerDone', payload: { gameId: publicState.gameId, playerId: localPlayer.playerId },
    })
    expect(state.players.every((player) => player.upgradeDone)).toBe(true)
    expect(canFinishUpgrade(state)).toBe(false)
    expect(gameStateReducer(state, {
      type: 'upgrade.playerDone', payload: { gameId: 'another-game', playerId: otherPlayer.playerId },
    })).toBe(state)

    state = gameStateReducer(state, { type: 'upgrade.started', payload: { gameId: publicState.gameId } })
    expect(state.players.every((player) => !player.upgradeDone)).toBe(true)
    expect(canFinishUpgrade(state)).toBe(true)
  })

  it('allows Done again after a rejected or unacknowledged request', () => {
    let state = gameStateReducer(upgradeState(), { type: 'upgrade-submit' })
    state = gameStateReducer(state, { type: 'upgrade-result', result: null })
    expect(state.error).toBe('No acknowledgement. Press Done again.')
    expect(canFinishUpgrade(state)).toBe(true)

    state = gameStateReducer(state, { type: 'upgrade-submit' })
    expect(state.error).toBeNull()
    state = gameStateReducer(state, { type: 'upgrade-result', result: { outcome: 'GAME_PAUSED' } })
    expect(state.error).toBe('Game paused. Press Done again once every player has reconnected.')
    expect(canFinishUpgrade(state)).toBe(true)
  })

  it('disables Done while paused or disconnected', () => {
    const state = upgradeState()
    const paused = gameStateReducer(state, { type: 'game.playerConnectionChanged', payload: {
      gameId: publicState.gameId, playerId: otherPlayer.playerId, connected: false, paused: true,
    } })
    expect(canFinishUpgrade(paused)).toBe(false)
    expect(canFinishUpgrade(gameStateReducer(state, { type: 'disconnected' }))).toBe(false)
  })
})

describe('clock sampling', () => {
  it('keeps where the programming deadline falls on this device\'s clock', () => {
    const state = gameStateReducer(programmingState(), { type: 'clock-sampled', localDeadline: 1234 })

    expect(state.localDeadline).toBe(1234)
    expect(gameStateReducer(state, { type: 'clock-sampled', localDeadline: 1234 })).toBe(state)
    expect(gameStateReducer(state, { type: 'clock-sampled', localDeadline: null }).localDeadline).toBeNull()
  })
})

describe('damage counts', () => {
  const damaged = (drawPile: number, discardPile: number) => ({
    type: 'cards.damageChanged' as const, payload: { gameId: publicState.gameId, drawPile, discardPile },
  })
  const play = (state: ClientGameState, index: number) =>
    gameStateReducer(state, { type: 'robot.actionResolved', payload: actions[index] })

  it('shows counts at once when no action is waiting to play', () => {
    const state = gameStateReducer(programmingState(), damaged(8, 1))

    expect(state.playback.damageCounts).toEqual({ drawPile: 8, discardPile: 1 })
  })

  it('shows counts straight away for the action that is already playing', () => {
    const state = gameStateReducer(play(programmingState(), 0), damaged(8, 1))

    expect(state.playback.damageCounts).toEqual({ drawPile: 8, discardPile: 1 })
  })

  it('holds counts until the action they follow starts playing', () => {
    let state = gameStateReducer(play(play(programmingState(), 0), 1), damaged(8, 1))
    expect(state.playback.damageCounts).toEqual({ drawPile: 0, discardPile: 0 })

    state = gameStateReducer(state, { type: 'complete' })

    expect(state.playback.active).toMatchObject(actions[1])
    expect(state.playback.damageCounts).toEqual({ drawPile: 8, discardPile: 1 })
  })

  it('shows each change as its own action starts', () => {
    let state = play(programmingState(), 0)
    state = gameStateReducer(play(state, 1), damaged(8, 1))
    state = gameStateReducer(play(state, 2), damaged(7, 2))

    state = gameStateReducer(state, { type: 'complete' })
    expect(state.playback.damageCounts).toEqual({ drawPile: 8, discardPile: 1 })

    state = gameStateReducer(state, { type: 'complete' })
    expect(state.playback.damageCounts).toEqual({ drawPile: 7, discardPile: 2 })
  })

  it('keeps counts that follow the last queued action, even when the new hand arrives first', () => {
    let state = play(play(selectProgram(), 0), 1)
    state = gameStateReducer(state, { type: 'cards.dealt', payload: hand })
    state = gameStateReducer(state, damaged(3, 0))
    expect(state.playback.damageCounts).toEqual({ drawPile: 0, discardPile: 0 })

    state = gameStateReducer(state, { type: 'complete' })
    expect(state.playback.damageCounts).toEqual({ drawPile: 3, discardPile: 0 })
    expect(state.handReady).toBe(false)

    state = gameStateReducer(state, { type: 'complete' })

    expect(state.handReady).toBe(true)
    expect(state.playback.damageCounts).toEqual({ drawPile: 3, discardPile: 0 })
  })

  it('starts from the counts the service reported on joining', () => {
    const state = gameStateReducer(createClientGameState(), {
      type: 'joined', result: { ...result, damageCounts: { drawPile: 4, discardPile: 2 } },
    })

    expect(state.playback.damageCounts).toEqual({ drawPile: 4, discardPile: 2 })
  })

  it('ignores counts for another game', () => {
    const state = gameStateReducer(programmingState(), {
      type: 'cards.damageChanged', payload: { gameId: 'other', drawPile: 8, discardPile: 1 },
    })

    expect(state.playback.damageCounts).toEqual({ drawPile: 0, discardPile: 0 })
  })
})
