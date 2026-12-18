import type {
  Card,
  CardsDealt,
  GamePhase,
  GameInitialization,
  Winner,
  PlayerAssignment,
  PlayerId,
  PlayerState,
  ProgramResult,
  ProgramFinalized,
  ProgrammingTimer,
  PublicRegisters,
  RebootDecision,
  SubmitProgram,
  DecisionGroup,
  UpgradeCard,
  UpgradeShop,
  VoteProposal,
  UpgradeDoneResult,
} from '@robo-rally/game-events'
import type { ServerEvent } from '../serverEvent.ts'
import { type BoardRenderModel } from './board/boardModel.ts'
import { createBoardFromSnapshot } from './board/boardFromSnapshot.ts'
import {
  createRobotPlaybackState,
  robotPlaybackReducer,
  type RobotPlaybackState,
} from './board/playback.ts'

export type ProgramCard = Card

export type Registers = readonly (ProgramCard | null)[]
type CompleteProgram = readonly [ProgramCard, ProgramCard, ProgramCard, ProgramCard, ProgramCard]

export type Player = {
  playerId: PlayerId
  username: string
  connected: boolean
  robotId: string | null
  programSubmitted: boolean
  upgradeDone: boolean
  registers: PublicRegisters
  upgrades: readonly UpgradeCard[]
}

// Presentation metadata is client-only, never part of PlayerState on the wire.
export type OpponentPlayer = PlayerState & Readonly<{
  robotId: string
  colour: string
}>

export type ClientGameState = {
  connected: boolean
  // A register edit was sent and not yet confirmed, so a recovered connection cannot be trusted.
  registersUnsaved: boolean
  // When the programming timer ends on this device's clock, as far as it can be told.
  localDeadline: number | null
  assignment: PlayerAssignment | null
  phase: GamePhase | null
  decisionGroup: DecisionGroup | null
  decisionPlayerId: PlayerId | null
  submittingDecisions: boolean
  programmingTimer: ProgrammingTimer
  rebootDecision: RebootDecision | null
  paused: boolean
  proposals: readonly VoteProposal[]
  players: readonly Player[]
  checkpointCount: number
  currentRound: number
  board: BoardRenderModel | null
  playback: RobotPlaybackState
  playbackRegisters: ReadonlyMap<PlayerId, PublicRegisters> | null
  hand: readonly ProgramCard[]
  registers: Registers
  registersPast: readonly Registers[]
  registersFuture: readonly Registers[]
  // Copy of the submitted program shown while its actions play back.
  playbackProgram: Registers | null
  handVersion: number
  handReady: boolean
  pendingHand: (CardsDealt & { program?: ProgramFinalized['cards'] }) | null
  submission: 'idle' | 'pending' | 'accepted' | 'uncertain'
  upgradeRequest: 'idle' | 'pending'
  aborted: boolean
  winner: Winner | null
  // The upgrade shop while the upgrade phase has it open, otherwise null.
  upgradeShop: UpgradeShop | null
  error: string | null
}

/** Everything that happens on this screen that the server did not report. */
export type LocalGameEvent =
  | { type: 'joined'; result: GameInitialization; reducedMotion?: boolean }
  | { type: 'submitting-decisions'}
  | { type: 'disconnected' }
  | { type: 'reconnected' }
  | { type: 'connect-error'; message: string }
  | { type: 'game-error'; message: string }
  | { type: 'registers-unsaved' }
  | { type: 'registers-saved' }
  | { type: 'clock-sampled'; localDeadline: number | null }
  | { type: 'advance' }
  | { type: 'complete' }
  | { type: 'place'; cardId: string; registerIndex: number }
  | { type: 'remove'; registerIndex: number }
  | { type: 'move'; fromIndex: number; toIndex: number }
  | { type: 'clear' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'submit' }
  | { type: 'result'; result: ProgramResult; handVersion: number }
  | { type: 'submission-unknown'; handVersion: number }
  | { type: 'upgrade-submit' }
  // A null result means the acknowledgement never arrived.
  | { type: 'upgrade-result'; result: UpgradeDoneResult | null }

export type GameStateEvent = ServerEvent | LocalGameEvent

// Listing every local event is checked by the compiler, so a new one cannot be forgotten.
const localGameEventTypes: Record<LocalGameEvent['type'], true> = {
  'joined': true, 'submitting-decisions': true, 'disconnected': true, 'reconnected': true, 'connect-error': true,
  'game-error': true, 'registers-unsaved': true, 'registers-saved': true, 'clock-sampled': true, 'advance': true, 'complete': true,
  'place': true, 'remove': true, 'move': true, 'clear': true, 'undo': true, 'redo': true, 'submit': true,
  'result': true, 'submission-unknown': true, 'upgrade-submit': true, 'upgrade-result': true,
}

export function isLocalGameEvent(event: { readonly type: string }): event is LocalGameEvent {
  return Object.hasOwn(localGameEventTypes, event.type)
}

export const USER_ALREADY_IN_GAME_MESSAGE =
  'This username is already participating from another connection.'

const connectErrors: Record<string, string> = {
  USER_ALREADY_IN_GAME: USER_ALREADY_IN_GAME_MESSAGE,
}

export const REGISTER_COUNT = 5

function emptyRegisters(): Registers {
  return Array.from({ length: REGISTER_COUNT }, () => null)
}

// Every round starts over: no program, no upgrade done and no revealed cards.
// While the previous round still plays back, the board reads the registers of
// the action being animated, so clearing them here never hides a played card.
function startRound(player: Player): Player {
  return {
    ...player,
    programSubmitted: false,
    upgradeDone: false,
    registers: [{ status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }],
  }
}

export function createClientGameState(): ClientGameState {
  return {
    connected: false,
    registersUnsaved: false,
    localDeadline: null,
    assignment: null,
    phase: null,
    programmingTimer: { status: 'IDLE' },
    rebootDecision: null,
    paused: false,
    proposals: [],
    players: [],
    checkpointCount: 0,
    currentRound: 1,
    board: null,
    playback: createRobotPlaybackState([]),
    playbackRegisters: null,
    hand: [],
    registers: emptyRegisters(),
    registersPast: [],
    registersFuture: [],
    decisionGroup: null,
    decisionPlayerId: null,
    submittingDecisions: false,
    playbackProgram: null,
    handVersion: 0,
    handReady: false,
    pendingHand: null,
    submission: 'idle',
    upgradeRequest: 'idle',
    aborted: false,
    winner:null,
    upgradeShop: null,
    error: null,
  }
}

export function canProgram(state: ClientGameState): boolean {
  return state.connected &&
    !state.paused &&
    !state.aborted &&
    state.winner === null &&
    state.assignment !== null &&
    state.phase === 'PROGRAMMING' &&
    state.programmingTimer.status !== 'CLOSED' &&
    state.handReady &&
    state.hand.length > 0 &&
    !state.playback.active &&
    state.submission === 'idle'
}

// The upgrade screen appears once the previous round has finished playing.
export function isUpgrading(state: ClientGameState): boolean {
  return state.phase === 'UPGRADE' && !state.playback.active && state.winner === null && !state.aborted
}

// The service counts a round as finished when the upgrade phase opens. The counter turns over with the upgrade screen.
export function getShownRound(state: ClientGameState): number {
  return state.phase === 'UPGRADE' && state.playback.active ? state.currentRound - 1 : state.currentRound
}

export function canFinishUpgrade(state: ClientGameState): boolean {
  return state.connected &&
    !state.paused &&
    isUpgrading(state) &&
    state.upgradeRequest === 'idle' &&
    state.players.find((player) => player.playerId === state.assignment?.playerId)?.upgradeDone === false
}

// Temporary upgrades can be used during the programming or activation phase (2016 Game Guide, p. 5).
export function canUseUpgrades(state: ClientGameState): boolean {
  return state.connected &&
    !state.paused &&
    !state.aborted &&
    state.winner === null &&
    state.assignment !== null &&
    (state.phase === 'PROGRAMMING' || state.phase === 'EXECUTING')
}

export function getChoosingRegister(state: ClientGameState) {
  const { decisionPlayerId, decisionGroup, playback } = state
  if (state.phase !== 'EXECUTING' || !decisionPlayerId || state.rebootDecision || playback.active) return null

  if (decisionPlayerId === state.assignment?.playerId) {
    const decision = decisionGroup?.decisions.find(({ kind }) => kind === 'card')
    return decision ? { playerId: decisionPlayerId, registerIndex: decision.registerIndex } : null
  }

  // The chooser's public registers arrive before the announcement of the decision.
  const player = state.players.find(({ playerId }) => playerId === decisionPlayerId)
  if (!player) return null
  const registerIndex = player.registers.findLastIndex(({ status }) => status === 'REVEALED')
  const slot = player.registers[registerIndex]
  if (slot?.status !== 'REVEALED' || (slot.instruction !== 'SANDBOX_ROUTINE' && slot.instruction !== 'WEASEL_ROUTINE')) return null
  return { playerId: decisionPlayerId, registerIndex }
}


export function getOtherPlayers(state: ClientGameState): readonly OpponentPlayer[] {
  return state.players.flatMap((player) => {
    const registers = state.playbackRegisters?.get(player.playerId) ?? player.registers
    if (player.playerId === state.assignment?.playerId) return []
    const robot = state.playback.robots.find((candidate) => candidate.robotId === player.robotId)
    return robot ? [{
      ...player,
      registers,
      robotId: robot.robotId,
      colour: robot.colour,
      lastCheckpoint: state.playback.checkpoints.get(player.playerId) ?? 0,
      energy: state.playback.energy.get(player.playerId) ?? 0,
    }] : []
  })
}

export type Standing = Readonly<{
  playerId: string
  username: string
  colour: string | undefined
  lastCheckpoint: number
  // Players with the same number of checkpoints share a place (1, 2, 2, 4).
  place: number
  isWinner: boolean
  isYou: boolean
  left: boolean
}>

// Final standings: the winner first, then everyone else by checkpoints collected.
export function getFinalStandings(state: ClientGameState): readonly Standing[] {
  const { winner } = state
  if (winner === null) return []
  const entries = state.players.map((player) => ({
    playerId: player.playerId,
    username: player.username,
    colour: state.playback.robots.find((robot) => robot.robotId === player.robotId)?.colour,
    lastCheckpoint: state.playback.checkpoints.get(player.playerId) ?? 0,
    left: false,
  }))
  // A winner who has already left still heads the standings.
  if (!entries.some((entry) => entry.playerId === winner.playerId)) {
    entries.push({ ...winner, colour: undefined, lastCheckpoint: state.checkpointCount, left: true })
  }
  const score = (entry: (typeof entries)[number]) =>
    entry.playerId === winner.playerId ? Number.POSITIVE_INFINITY : entry.lastCheckpoint
  const ranked = entries.toSorted((first, second) => score(second) - score(first))
  return ranked.map((entry) => ({
    ...entry,
    place: 1 + ranked.filter((other) => score(other) > score(entry)).length,
    isWinner: entry.playerId === winner.playerId,
    isYou: entry.playerId === state.assignment?.playerId,
  }))
}

export function createSubmission(state: ClientGameState): SubmitProgram | null {
  if (!canProgram(state) || !isSubmittableProgram(state.registers)) return null
  const [first, second, third, fourth, fifth] = state.registers
  return {
    cardIds: [first.id, second.id, third.id, fourth.id, fifth.id],
  }
}

function isHandEligible(state: ClientGameState, hand: CardsDealt): boolean {
  return hand.gameId === state.assignment?.gameId &&
    hand.playerId === state.assignment.playerId
}

function adoptPendingHand(state: ClientGameState): ClientGameState {
  const hand = state.pendingHand
  if (!hand) return state
  return {
    ...state,
    hand: hand.cards,
    handVersion: state.handVersion + 1,
    pendingHand: null,
    registers: hand.program ?? emptyRegisters(),
    registersPast: [],
    registersFuture: [],
  }
}

// Keep the next hand pending until the previous round has finished playing.
function activateHand(state: ClientGameState): ClientGameState {
  const hand = state.pendingHand
  if (!hand) return state
  if (!isHandEligible(state, hand)) return { ...state, pendingHand: null }
  if (state.phase !== 'PROGRAMMING' || state.playback.active) {
    return state
  }
  return {
    ...adoptPendingHand(state),
    handReady: true,
    playbackProgram: null,
    submission: hand.program ? 'accepted' : 'idle',
    error: state.connected ? null : state.error,
  }
}

function updatePlayback(state: ClientGameState, playback: RobotPlaybackState): ClientGameState {
  const active = playback.active && !('kind' in playback.active) ? playback.active : null
  return {
    ...state,
    playback,
    playbackRegisters: playback.active ? (active?.publicRegisters ?? state.playbackRegisters) : null,
    playbackProgram: active?.program ?? (state.decisionPlayerId ? state.registers : state.playbackProgram),
  }
}

function playRebootFall(state: ClientGameState, choice: RebootDecision, reducedMotion?: boolean): ClientGameState {
  return updatePlayback(state, robotPlaybackReducer(state.playback, {
    type: 'enqueue', board: reducedMotion ? null : state.board,
    action: {
      kind: 'REBOOT', stage: 'fall', robotId: choice.robotId,
      position: { coordinate: choice.fellAt, orientation: choice.orientation },
    },
  }))
}

function finishPlayback(state: ClientGameState): ClientGameState {
  if (state.playback.active || state.phase !== 'PROGRAMMING') return state
  return activateHand({
    ...state,
    playbackProgram: null,
    registers: state.playbackProgram ? emptyRegisters() : state.registers,
  })
}

// A timer started by another client must make the new hand available immediately.
function finishPreviousRound(state: ClientGameState): ClientGameState {
  if (state.phase !== 'PROGRAMMING' || !state.pendingHand || state.programmingTimer.status !== 'RUNNING') return state
  return finishPlayback(updatePlayback(state, robotPlaybackReducer(state.playback, { type: 'finish' })))
}

export function gameStateReducer(
  state: ClientGameState,
  event: GameStateEvent,
): ClientGameState {
  switch (event.type) {
    case 'game.decisionsChanged': {
      if (event.payload.gameId !== state.assignment?.gameId) {
        return state
      }

      const { decisionGroup, decisionPlayerId, rebootDecision, completedReboot, startedAction } = event.payload
      const ready = decisionPlayerId ? adoptPendingHand(state) : state
      let next: ClientGameState = {
        ...ready,
        decisionGroup: decisionGroup ?? null,
        decisionPlayerId,
        rebootDecision: rebootDecision ?? null,
        submittingDecisions: false,
        error: null,
        ...(decisionPlayerId && {
          phase: 'EXECUTING' as const,
          handReady: false,
          playbackProgram: ready.playback.active ? ready.playbackProgram : ready.registers,
        }),
      }
      if (startedAction) next = gameStateReducer(next, 'kind' in startedAction
        ? { type: 'environment.stepResolved', payload: startedAction, reducedMotion: event.reducedMotion }
        : { type: 'robot.actionResolved', payload: startedAction, reducedMotion: event.reducedMotion })
      if (completedReboot) {
        const robot = state.playback.robots.find(({ robotId }) => robotId === completedReboot.robotId)
        const orientation = completedReboot.orientation ?? robot?.position.orientation
        if (orientation) next = updatePlayback(next, robotPlaybackReducer(next.playback, {
          type: 'enqueue', board: event.reducedMotion ? null : state.board,
          action: {
            kind: 'REBOOT', stage: 'landing', robotId: completedReboot.robotId, clearance: completedReboot.clearance,
            position: { coordinate: completedReboot.landedAt, orientation },
          },
        }))
      }
      return rebootDecision && rebootDecision.id !== state.rebootDecision?.id
        ? playRebootFall(next, rebootDecision, event.reducedMotion) : next
    }

    case 'submitting-decisions':
      return {
        ...state,
        submittingDecisions: true,
        error: null,
      }
    case 'game-error':
      return { ...state, submittingDecisions: false, error: event.message }
    case 'registers-unsaved':
      return state.registersUnsaved ? state : { ...state, registersUnsaved: true }
    case 'clock-sampled':
      return state.localDeadline === event.localDeadline ? state : { ...state, localDeadline: event.localDeadline }
    case 'registers-saved':
      return state.registersUnsaved ? { ...state, registersUnsaved: false } : state
    case 'game.registersChanged': {
      const { gameId, playerId, registers } = event.payload
      if (gameId !== state.assignment?.gameId ||
          !state.players.some((player) => player.playerId === playerId)) return state
      return {
        ...state,
        players: state.players.map((player) => player.playerId === playerId ? { ...player, registers } : player),
      }
    }
    case 'program.submitted': {
      const { gameId, playerId } = event.payload
      if (gameId !== state.assignment?.gameId ||
          !state.players.some((player) => player.playerId === playerId)) return state
      return {
        ...state,
        players: state.players.map((player) => player.playerId === playerId ? { ...player, programSubmitted: true } : player),
      }
    }
    case 'upgrade.started':
      if (event.payload.gameId !== state.assignment?.gameId) return state
      return {
        ...state,
        // The service counts a round as complete when the upgrade phase opens. A snapshot taken during it already has that count.
        currentRound: state.phase === 'UPGRADE' ? state.currentRound : state.currentRound + 1,
        phase: 'UPGRADE',
        handReady: false,
        upgradeRequest: 'idle',
        players: state.players.map(startRound),
      }
    case 'upgrade.playerDone': {
      const { gameId, playerId } = event.payload
      if (gameId !== state.assignment?.gameId || state.phase !== 'UPGRADE' ||
          !state.players.some((player) => player.playerId === playerId)) return state
      return {
        ...state,
        players: state.players.map((player) => player.playerId === playerId ? { ...player, upgradeDone: true } : player),
      }
    }
    case 'upgrade-submit':
      return canFinishUpgrade(state) ? { ...state, upgradeRequest: 'pending', error: null } : state
    case 'upgrade-result': {
      if (state.upgradeRequest !== 'pending') return state
      const outcome = event.result?.outcome
      if (outcome === 'ACCEPTED' || outcome === 'ALREADY_DONE') {
        return {
          ...state,
          upgradeRequest: 'idle',
          error: null,
          players: state.players.map((player) =>
            player.playerId === state.assignment?.playerId ? { ...player, upgradeDone: true } : player),
        }
      }
      return {
        ...state,
        upgradeRequest: 'idle',
        error: outcome === undefined ? 'No acknowledgement. Press Done again.'
          : outcome === 'GAME_PAUSED' ? 'Game paused. Press Done again once every player has reconnected.'
            : 'Could not finish the upgrade phase. Try again.',
      }
    }
    case 'game.votesChanged':
      if (event.payload.gameId !== state.assignment?.gameId) return state
      return { ...state, proposals: event.payload.proposals }
    case 'game.playerLeft': {
      const { gameId, playerId, robotId } = event.payload
      if (gameId !== state.assignment?.gameId ||
        !state.players.some((player) => player.playerId === playerId)) return state
      return finishPlayback(updatePlayback({
        ...state,
        paused: event.payload.paused ?? state.paused,
        players: state.players.filter((player) => player.playerId !== playerId),
      }, robotPlaybackReducer(state.playback, { type: 'remove', robotId })))
    }
    case 'environment.stepResolved': {
      const result = event.payload
      if (result.gameId !== state.assignment?.gameId) return state
      const action = result.kind === 'CHECKPOINTS' ? {
        ...result,
        checkpointProgress: result.checkpointProgress.filter(({ playerId, lastCheckpoint }) =>
          Number.isSafeInteger(lastCheckpoint) && lastCheckpoint > 0 && lastCheckpoint <= state.checkpointCount &&
          state.players.some((player) => player.playerId === playerId)),
      } : result.kind === 'ENERGY' ? {
        ...result,
        energyCollected: result.energyCollected.filter(({ playerId, energy }) =>
          Number.isSafeInteger(energy) && energy > 0 &&
          state.players.some((player) => player.playerId === playerId)),
      } : result
      return updatePlayback(state, robotPlaybackReducer(state.playback, {
        type: 'enqueue', action, board: event.reducedMotion ? null : state.board,
      }))
    }
    case 'upgrade.used': {
      const { gameId, playerId, card, energy } = event.payload
      if (gameId !== state.assignment?.gameId || !Number.isSafeInteger(energy) || energy < 0 ||
        !state.players.some((player) => player.playerId === playerId)) return state
      return updatePlayback({
        ...state,
        players: state.players.map((player) => player.playerId === playerId
          ? { ...player, upgrades: player.upgrades.filter(({ cardId }) => cardId !== card.cardId) }
          : player),
      }, robotPlaybackReducer(state.playback, {
        type: 'enqueue', action: { kind: 'ENERGY_TOTAL', playerId, energy },
      }))
    }
    case 'upgrade.shopChanged': {
      const { gameId, shop } = event.payload
      if (gameId !== state.assignment?.gameId) return state
      return { ...state, upgradeShop: shop }
    }
    case 'upgrade.bought': {
      const { gameId, playerId, card, energy } = event.payload
      if (gameId !== state.assignment?.gameId || !Number.isSafeInteger(energy) || energy < 0 ||
        !state.players.some((player) => player.playerId === playerId)) return state
      return updatePlayback({
        ...state,
        players: state.players.map((player) => player.playerId === playerId &&
          !player.upgrades.some(({ cardId }) => cardId === card.cardId)
          ? { ...player, upgrades: [...player.upgrades, card] }
          : player),
      }, robotPlaybackReducer(state.playback, {
        type: 'enqueue', action: { kind: 'ENERGY_TOTAL', playerId, energy },
      }))
    }
    case 'game.playerConnectionChanged': {
      const { gameId, playerId, connected, paused } = event.payload
      if (gameId !== state.assignment?.gameId) return state
      return {
        ...state,
        paused,
        players: state.players.map((player) =>
          player.playerId === playerId ? { ...player, connected } : player),
      }
    }
    case 'disconnected':
      return {
        ...state,
        connected: false,
        submittingDecisions: false,
        upgradeRequest: 'idle',
        error: 'Connection lost. Reconnecting… Your program was not resent.',
      }
    case 'reconnected':
      return { ...state, connected: true, error: null }
    case 'connect-error': {
      const message = connectErrors[event.message]
      return message && state.assignment !== null ? { ...state, error: message } : state
    }
    case 'game.aborted':
      return {
        ...state,
        aborted: true,
        rebootDecision: null,
        programmingTimer: { status: 'CLOSED' },
        error: 'This game has encountered an error and cannot continue.',
      }
    case 'game.won':
      if (event.payload.gameId !== state.assignment?.gameId || state.winner !== null) return state
              return {
        ...state,
        winner: { playerId: event.payload.playerId, username: event.payload.username },
        programmingTimer: { status: 'CLOSED' },
      }

    case 'joined': {
      const { result } = event
      const snapshot = result.state
      const joined: ClientGameState = {
        ...createClientGameState(),
        connected: true,
        assignment: result.assignment,
        hand: result.hand,
        registers: result.program,
        playbackProgram: snapshot.phase === 'EXECUTING' ? result.program : null,
        handVersion: result.hand.length > 0 ? 1 : 0,
        // After submitting, the hand is empty until the next round is dealt.
        handReady: snapshot.phase === 'PROGRAMMING' && (result.hand.length > 0 || result.programSubmitted),
        submission: result.programSubmitted ? 'accepted' : 'idle',
        phase: snapshot.phase,
        decisionGroup: result.decisionGroup ?? null,
        decisionPlayerId: snapshot.decisionPlayerId ?? null,
        programmingTimer: snapshot.programmingTimer,
        rebootDecision: snapshot.rebootDecision ?? null,
        paused: snapshot.paused,
        proposals: snapshot.proposals ?? [],
        aborted: snapshot.aborted,
        winner: snapshot.winner,
        upgradeShop: snapshot.upgradeShop,
        error: snapshot.aborted ? 'This game has encountered an error and cannot continue.' : null,
        checkpointCount: snapshot.checkpointCount,
        currentRound: snapshot.currentRound,
        players: snapshot.players.map((player) => ({
          playerId: player.playerId, username: player.username, connected: player.connected,
          robotId: snapshot.robots.find((robot) => robot.playerId === player.playerId)?.robotId ?? null,
          programSubmitted: player.programSubmitted,
          upgradeDone: player.upgradeDone,
          registers: player.registers,
          upgrades: player.upgrades,
        })),
        playback: createRobotPlaybackState(snapshot.robots, snapshot.players, result.damageCounts),
        board: createBoardFromSnapshot(snapshot.board, snapshot.antenna),
      }
      return joined.rebootDecision ? playRebootFall(joined, joined.rebootDecision, event.reducedMotion) : joined
    }
    case 'cards.damageChanged': {
      const { gameId, drawPile, discardPile } = event.payload
      if (gameId !== state.assignment?.gameId) return state
      // Shown with the action it follows, like energy and checkpoints.
      return {
        ...state,
        playback: robotPlaybackReducer(state.playback, { type: 'damage', counts: { drawPile, discardPile } }),
      }
    }
    case 'cards.dealt': {
      const hand = event.payload
      if (!isHandEligible(state, hand) ||
        (state.phase === 'PROGRAMMING' && (state.handReady || state.pendingHand))) return state
      return finishPreviousRound(activateHand({
        ...state,
        phase: 'PROGRAMMING',
        handReady: false,
        pendingHand: hand,
        // The shop closes with the upgrade phase that dealt these cards.
        upgradeShop: null,
        players: state.players.map(startRound),
      }))
    }
    case 'robot.actionResolved': {
      const actionPlayerId = event.payload.playerId
      const player = state.players.find((candidate) => candidate.robotId === event.payload.robotId)
      // Keep pushes playable even if only a pushed robot is known; reveal only the actor's registers.
      if (event.payload.gameId !== state.assignment?.gameId ||
          (player !== undefined && actionPlayerId !== player.playerId) ||
          !Number.isInteger(event.payload.registerIndex) || event.payload.registerIndex < 0 ||
          event.payload.registerIndex >= REGISTER_COUNT ||
          !state.playback.robots.some((robot) => robot.robotId === event.payload.robotId ||
            event.payload.pushedRobots.some((pushed) => pushed.robotId === robot.robotId))) return state
      const { robotId, registerIndex, instruction, reboots } = event.payload
      const wormReboot = reboots.some((reboot) => reboot.robotId === robotId && reboot.cause === 'WORM')
      const registers: [...PublicRegisters] | null = player ? [...player.registers] : null
      if (registers) {
        registers[registerIndex] = { status: 'REVEALED', instruction }
        if (wormReboot) registers.fill({ status: 'EMPTY' }, registerIndex + 1)
      }
      const next = adoptPendingHand(state)
      const program = wormReboot && next.assignment?.robotId === robotId
        ? next.registers.map((card, index) => index <= registerIndex ? card : null)
        : next.registers
      const players = player && registers ? next.players.map((candidate) => candidate.playerId === player.playerId
        ? { ...candidate, registers } : candidate) : next.players
      const { energy, ...resolved } = event.payload
      const action = {
        ...resolved,
        ...(energy !== undefined && Number.isSafeInteger(energy) && energy >= 0 ? { energy } : {}),
        handVersion: player ? next.handVersion : undefined,
        program,
        publicRegisters: new Map(players.map((candidate) => [candidate.playerId, candidate.registers])),
      }
      return updatePlayback({
        ...next,
        phase: 'EXECUTING',
        handReady: false,
        pendingHand: null,
        registers: program,
        playbackProgram: state.playbackProgram ??
          (state.registers.some((card) => card !== null) ? state.registers : null),
        players,
      }, robotPlaybackReducer(next.playback, {
        type: 'enqueue', action, board: event.reducedMotion ? null : state.board,
      }))
    }
    case 'advance':
    case 'complete':
      return finishPlayback(updatePlayback(
        state,
        robotPlaybackReducer(state.playback, { type: event.type }),
      ))
    case 'place': {
      if (!canProgram(state)) return state
      const card = state.hand.find((candidate) => candidate.id === event.cardId)
      if (!card) return state
      if (!canPlaceInRegister(card, event.registerIndex)) {
        return { ...state, error: 'Again needs a previous register.' }
      }
      const registers = placeCard(state.registers, card, event.registerIndex)
      return registers === state.registers ? state : {
        ...state,
        registers,
        error: null,
        registersPast: [...state.registersPast, state.registers],
        registersFuture: [],
      }
    }
    case 'remove': {
      if (!canProgram(state)) return state
      const registers = removeCard(state.registers, event.registerIndex)
      return registers === state.registers ? state : {
        ...state,
        registers,
        registersPast: [...state.registersPast, state.registers],
        registersFuture: [],
      }
    }
    case 'move': {
      if (!canProgram(state)) return state
      const registers = moveCard(state.registers, event.fromIndex, event.toIndex)
      return registers === state.registers ? state : {
        ...state,
        registers,
        registersPast: [...state.registersPast, state.registers],
        registersFuture: [],
      }
    }
    case 'clear': {
      if (!canProgram(state) || state.registers.every((card) => card === null)) return state
      return {
        ...state,
        registers: emptyRegisters(),
        registersPast: [...state.registersPast, state.registers],
        registersFuture: [],
      }
    }
    case 'undo': {
      if (!canProgram(state) || state.registersPast.length === 0) return state
      const previous = state.registersPast[state.registersPast.length - 1]
      return {
        ...state,
        registers: previous,
        registersPast: state.registersPast.slice(0, -1),
        registersFuture: [...state.registersFuture, state.registers],
      }
    }
    case 'redo': {
      if (!canProgram(state) || state.registersFuture.length === 0) return state
      const next = state.registersFuture[state.registersFuture.length - 1]
      return {
        ...state,
        registers: next,
        registersFuture: state.registersFuture.slice(0, -1),
        registersPast: [...state.registersPast, state.registers],
      }
    }
    case 'submit':
      return createSubmission(state) ? { ...state, submission: 'pending', error: null } : state
    case 'program.finalized': {
      const { gameId, playerId, cards } = event.payload
      if (gameId !== state.assignment?.gameId || playerId !== state.assignment.playerId) return state
      return {
        ...state,
        ...(state.pendingHand ? { pendingHand: { ...state.pendingHand, program: cards } } : { registers: cards }),
        registersPast: [],
        registersFuture: [],
        submission: 'accepted',
        error: null,
      }
    }
    case 'program.timerChanged':
      if (event.payload.gameId !== state.assignment?.gameId) return state
      return finishPreviousRound({ ...state, programmingTimer: event.payload.timer })
    case 'result': {
      if (event.handVersion !== state.handVersion || state.submission !== 'pending') return state
      if (event.result.outcome === 'ACCEPTED' || event.result.outcome === 'ALREADY_SUBMITTED') {
        return { ...state, submission: 'accepted', error: null }
      }
      if (event.result.outcome === 'GAME_PAUSED') {
        return {
          ...state,
          submission: 'idle',
          error: 'Game paused. Your program was not submitted — try again once reconnected.',
        }
      }
      if (event.result.outcome === 'GAME_ABORTED') {
        return {
          ...state,
          submission: 'idle',
          aborted: true,
          error: 'This game has encountered an error and cannot continue.',
        }
      }
      if (event.result.outcome === 'WRONG_PHASE') {
        return {
          ...state,
          submission: 'idle',
          error: 'The round already moved on before your submission arrived.',
        }
      }
      return { ...state, submission: 'idle', error: 'Program rejected. Adjust your selection and try again.' }
    }
    case 'submission-unknown':
      if (event.handVersion !== state.handVersion || state.submission !== 'pending') return state
      return {
        ...state,
        submission: 'uncertain',
        error: 'No submission acknowledgement. Waiting for the server; your program will not be resent.',
      }
    default:
      return state
  }
}

// Places a card when allowed.
export function placeCard(
  registers: Registers,
  card: ProgramCard,
  registerIndex: number,
): Registers {
  const cannotPlace =
    !Number.isInteger(registerIndex) ||
    registerIndex < 0 ||
    registerIndex >= registers.length ||
    !canPlaceInRegister(card, registerIndex) ||
    registers.some((registeredCard) => registeredCard?.id === card.id)

  if (cannotPlace) return registers

  return registers.map((registeredCard, index) =>
    index === registerIndex ? card : registeredCard,
  )
}

// Removes a registered card.
export function removeCard(
  registers: Registers,
  registerIndex: number,
): Registers {
  const cannotRemove =
    !Number.isInteger(registerIndex) ||
    registerIndex < 0 ||
    registerIndex >= registers.length ||
    registers[registerIndex] === null

  if (cannotRemove) return registers

  return registers.map((registeredCard, index) =>
    index === registerIndex ? null : registeredCard,
  )
}
export function moveCard(
  registers: Registers,
  fromIndex: number,
  toIndex: number,
): Registers {
  const isRegister = (index: number) =>
    Number.isInteger(index) && index >= 0 && index < registers.length
  const cannotMove =
    !isRegister(fromIndex) ||
    !isRegister(toIndex) ||
    fromIndex === toIndex ||
    !canPlaceInRegister(registers[fromIndex], toIndex) ||
    !canPlaceInRegister(registers[toIndex], fromIndex) ||
    registers[fromIndex] === null

  if (cannotMove) return registers

  return registers.map((registeredCard, index) => {
    if (index === fromIndex) return registers[toIndex]
    if (index === toIndex) return registers[fromIndex]
    return registeredCard
  })
}

function canPlaceInRegister(card: ProgramCard | null, index: number): boolean {
  return index !== 0 || card?.instruction !== 'AGAIN'
}

export function isSubmittableProgram(registers: Registers): registers is CompleteProgram {
  return registers.length === REGISTER_COUNT &&
    registers.every((card, index) => card !== null && canPlaceInRegister(card, index))
}
