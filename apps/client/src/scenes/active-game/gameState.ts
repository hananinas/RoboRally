import type {
  Card,
  CardsDealt,
  GamePhase,
  GameInitialization,
  GameWon,
  Instruction,
  Winner,
  PlayerAssignment,
  PlayerConnectionChanged,
  EnvironmentStepResolved,
  PlayerId,
  PlayerState,
  PlayerLeft,
  ProgramResult,
  ProgramFinalized,
  ProgrammingTimer,
  ProgramTimerChanged,
  ProgramSubmitted,
  PublicRegisters,
  RegistersChanged,
  RobotActionResolved,
  RebootDecision,
  SubmitProgram,
  DecisionsChanged,
  DecisionGroup,
  VoteProposal,
  VotesChanged,
} from '@robo-rally/game-events'
import { type BoardRenderModel } from './board/boardModel.ts'
import { createBoardFromSnapshot } from './board/boardFromSnapshot.ts'
import {
  createRobotPlaybackState,
  robotPlaybackReducer,
  type PlaybackRegister,
  type PlaybackRegisters,
  type RobotPlaybackState,
} from './board/robotPlayback.ts'

export type ProgramCard = Card

export type Registers = readonly (ProgramCard | null)[]

export type Player = {
  playerId: PlayerId
  username: string
  connected: boolean
  robotId: string | null
  programSubmitted: boolean
  registers: PublicRegisters
}

// Presentation metadata is client-only, never part of PlayerState on the wire.
export type OpponentPlayer = PlayerState & Readonly<{
  robotId: string
  colour: string
}> & PlayerRegisterPlayback

export type RegisterTiming = 'future' | 'current' | 'past' | null

type PlayerRegisterPlayback = Readonly<{
  registers: PublicRegisters
  handVersion: number
  activeRegister: Readonly<{ index: number; instruction: Instruction }> | null
  registerTimings: readonly RegisterTiming[]
}>

export type ClientGameState = {
  connected: boolean
  connectionGeneration: number
  assignment: PlayerAssignment | null
  phase: GamePhase | null
  decisionGroup: DecisionGroup | null
  decisionPlayerId: PlayerId | null
  cardAwaitingPlayback: PlaybackRegister | null
  submittingDecisions: boolean
  programmingTimer: ProgrammingTimer
  rebootDecision: RebootDecision | null
  paused: boolean
  proposals: readonly VoteProposal[]
  players: readonly Player[]
  checkpointCount: number
  board: BoardRenderModel | null
  playback: RobotPlaybackState
  playbackRegisters: PlaybackRegisters | null
  hand: readonly ProgramCard[]
  registers: Registers
  registersPast: readonly Registers[]
  registersFuture: readonly Registers[]
  handVersion: number
  handReady: boolean
  pendingHand: (CardsDealt & { program?: ProgramFinalized['cards'] }) | null
  submission: 'idle' | 'pending' | 'accepted' | 'uncertain'
  aborted: boolean
  winner: Winner | null
  error: string | null
}

export type GameStateEvent =
  | { type: 'joined'; result: GameInitialization; reducedMotion?: boolean }
  | { type: 'votes-changed'; payload: VotesChanged }
  | { type: 'player-left'; payload: PlayerLeft }
  | { type: 'player-connection-changed'; payload: PlayerConnectionChanged }
  | { type: 'environment'; result: EnvironmentStepResolved; reducedMotion?: boolean }
  | { type: 'registers-changed'; payload: RegistersChanged }
  | { type: 'program-submitted'; payload: ProgramSubmitted }
  | { type: 'decisions-changed'; payload: DecisionsChanged; reducedMotion?: boolean }
  | { type: 'submitting-decisions'}
  | { type: 'disconnected' }
  | { type: 'reconnected' }
  | { type: 'connect-error'; message: string }
  | { type: 'aborted' }
  | { type: 'won'; payload: GameWon }
  | { type: 'dealt'; hand: CardsDealt }
  | { type: 'reset' }
  | { type: 'error'; message: string }
  | { type: 'action'; action: RobotActionResolved; reducedMotion?: boolean; startsStagedReboot?: true }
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
  | { type: 'program-finalized'; payload: ProgramFinalized }
  | { type: 'timer-changed'; payload: ProgramTimerChanged }

export const USER_ALREADY_IN_GAME_MESSAGE =
  'This username is already participating from another connection.'

const connectErrors: Record<string, string> = {
  USER_ALREADY_IN_GAME: USER_ALREADY_IN_GAME_MESSAGE,
}

export const REGISTER_COUNT = 5

function emptyRegisters(): Registers {
  return Array.from({ length: REGISTER_COUNT }, () => null)
}

export function createClientGameState(): ClientGameState {
  return {
    connected: false,
    connectionGeneration: 0,
    assignment: null,
    phase: null,
    programmingTimer: { status: 'IDLE' },
    rebootDecision: null,
    paused: false,
    proposals: [],
    players: [],
    checkpointCount: 0,
    board: null,
    playback: createRobotPlaybackState([]),
    playbackRegisters: null,
    hand: [],
    registers: emptyRegisters(),
    registersPast: [],
    registersFuture: [],
    decisionGroup: null,
    decisionPlayerId: null,
    cardAwaitingPlayback: null,
    submittingDecisions: false,
    handVersion: 0,
    handReady: false,
    pendingHand: null,
    submission: 'idle',
    aborted: false,
    winner:null,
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


export function getRegisterPlayback(state: ClientGameState) {
  const { active, pending, rebootingRegister } = state.playback
  const { cardAwaitingPlayback, playbackRegisters } = state
  const phase = active ? 'EXECUTING' : state.phase
  const activeCard = active && !('kind' in active) && !active.rebootsStaged ? active : null
  const waitingForCard = active === null && phase === 'EXECUTING' && !state.aborted && state.winner === null
  const currentRegister = rebootingRegister ?? activeCard ?? (waitingForCard ? cardAwaitingPlayback : null)
  const queuedRegisters = pending.flatMap(({ action }) => 'kind' in action ? [] : [action])
  const pendingRegisters = cardAwaitingPlayback ? [...queuedRegisters, cardAwaitingPlayback] : queuedRegisters
  const liveHandVersion = state.pendingHand ? state.handVersion + 1 : state.handVersion

  function forPlayer(player: Player): PlayerRegisterPlayback {
    const snapshot = playbackRegisters?.players.get(player.playerId)
    const registers = snapshot ?? player.registers
    const handVersion = snapshot && playbackRegisters ? playbackRegisters.handVersion : liveHandVersion
    const currentRoundRegister = currentRegister?.handVersion === handVersion ? currentRegister : null
    const activeRegister = phase === 'EXECUTING' && currentRoundRegister?.playerId === player.playerId
      ? { index: currentRoundRegister.registerIndex, instruction: currentRoundRegister.instruction } : null
    const registerTimings = registers.map((slot, index): RegisterTiming => {
      if (activeRegister?.index === index) return 'current'
      if (phase !== 'EXECUTING') return null
      if (slot.status !== 'REVEALED' ||
          (currentRoundRegister && index > currentRoundRegister.registerIndex) ||
          pendingRegisters.some((register) => register.handVersion === handVersion &&
            register.playerId === player.playerId && register.registerIndex === index)) return 'future'
      return 'past'
    })
    return { registers, handVersion, activeRegister, registerTimings }
  }

  return { phase, forPlayer }
}

export function getOtherPlayers(state: ClientGameState, playback = getRegisterPlayback(state)): readonly OpponentPlayer[] {
  return state.players.flatMap((player) => {
    if (player.playerId === state.assignment?.playerId) return []
    const robot = state.playback.robots.find((candidate) => candidate.robotId === player.robotId)
    return robot ? [{
      ...player,
      ...playback.forPlayer(player),
      robotId: robot.robotId,
      colour: robot.colour,
      lastCheckpoint: state.playback.checkpoints.get(player.playerId) ?? 0,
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
  if (!canProgram(state) || state.assignment === null) return null
  const [first, second, third, fourth, fifth] = state.registers
  if (!first || !second || !third || !fourth || !fifth) return null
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
    cardAwaitingPlayback: null,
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
    submission: hand.program ? 'accepted' : 'idle',
    error: state.connected ? null : state.error,
  }
}

function enterActivation(state: ClientGameState): ClientGameState {
  const ready = adoptPendingHand(state)
  return {
    ...ready,
    phase: 'EXECUTING',
    handReady: false,
  }
}

function updatePlayback(state: ClientGameState, playback: RobotPlaybackState): ClientGameState {
  const active = playback.active && !('kind' in playback.active) ? playback.active : null
  const awaiting = state.cardAwaitingPlayback
  const choicePlaying = awaiting && active && active.playerId === awaiting.playerId &&
    active.handVersion === awaiting.handVersion && active.registerIndex === awaiting.registerIndex
  return {
    ...state,
    playback,
    cardAwaitingPlayback: choicePlaying ? null : awaiting,
    playbackRegisters: playback.active || playback.rebootingRegister
      ? (active?.registers ?? state.playbackRegisters) : null,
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

// A timer started by another client must make the new hand available immediately.
function finishPreviousRound(state: ClientGameState): ClientGameState {
  if (state.phase !== 'PROGRAMMING' || !state.pendingHand || state.programmingTimer.status !== 'RUNNING') return state
  return activateHand(updatePlayback(state, robotPlaybackReducer(state.playback, { type: 'finish' })))
}

export function gameStateReducer(
  state: ClientGameState,
  event: GameStateEvent,
): ClientGameState {
  switch (event.type) {
    case 'decisions-changed': {
      if (event.payload.gameId !== state.assignment?.gameId) {
        return state
      }

      const { decisionGroup, decisionPlayerId, awaitingRegister, rebootDecision, completedReboot, startedAction } = event.payload
      const ready = decisionPlayerId ? enterActivation(state) : state
      const cardChoice = awaitingRegister?.kind === 'card-choice' ? awaitingRegister : undefined
      let next: ClientGameState = {
        ...ready,
        decisionGroup: decisionGroup ?? null,
        decisionPlayerId,
        // The decision can clear before its action comes through the playback queue.
        cardAwaitingPlayback: cardChoice ? { ...cardChoice, handVersion: ready.handVersion } : ready.cardAwaitingPlayback,
        players: cardChoice ? ready.players.map((player) => {
          if (player.playerId !== cardChoice.playerId) return player
          const registers: [...PublicRegisters] = [...player.registers]
          registers[cardChoice.registerIndex] = { status: 'REVEALED', instruction: cardChoice.instruction }
          return { ...player, registers }
        }) : ready.players,
        rebootDecision: rebootDecision ?? null,
        submittingDecisions: false,
        error: null,
      }
      if (startedAction) next = gameStateReducer(next, 'kind' in startedAction
        ? { type: 'environment', result: startedAction, reducedMotion: event.reducedMotion }
        : { type: 'action', action: startedAction, reducedMotion: event.reducedMotion, startsStagedReboot: true })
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
    case 'error':
      return { ...state, submittingDecisions: false, error: event.message }
    case 'registers-changed': {
      const { gameId, playerId, registers } = event.payload
      if (gameId !== state.assignment?.gameId) return state
      if (!state.players.some((player) => player.playerId === playerId)) return state

      return {
        ...state,
        players: state.players.map((player) => player.playerId === playerId ? { ...player, registers } : player),
      }
    }
    case 'program-submitted': {
      const { gameId, playerId } = event.payload
      if (gameId !== state.assignment?.gameId ||
          !state.players.some((player) => player.playerId === playerId)) return state
      return {
        ...state,
        players: state.players.map((player) => player.playerId === playerId ? { ...player, programSubmitted: true } : player),
      }
    }
    case 'votes-changed':
      if (event.payload.gameId !== state.assignment?.gameId) return state
      return { ...state, proposals: event.payload.proposals }
    case 'player-left': {
      const { gameId, playerId, robotId } = event.payload
      if (gameId !== state.assignment?.gameId ||
        !state.players.some((player) => player.playerId === playerId)) return state
      const playback = state.playback.rebootingRegister?.playerId === playerId
        ? { ...state.playback, rebootingRegister: null } : state.playback
      return activateHand(updatePlayback({
        ...state,
        paused: event.payload.paused ?? state.paused,
        cardAwaitingPlayback: state.cardAwaitingPlayback?.playerId === playerId ? null : state.cardAwaitingPlayback,
        players: state.players.filter((player) => player.playerId !== playerId),
      }, robotPlaybackReducer(playback, { type: 'remove', robotId })))
    }
    case 'environment': {
      const { result } = event
      if (result.gameId !== state.assignment?.gameId) return state
      const action = result.kind === 'CHECKPOINTS' ? {
        ...result,
        checkpointProgress: result.checkpointProgress.filter(({ playerId, lastCheckpoint }) =>
          Number.isSafeInteger(lastCheckpoint) && lastCheckpoint > 0 && lastCheckpoint <= state.checkpointCount &&
          state.players.some((player) => player.playerId === playerId)),
      } : result
      return updatePlayback(state, robotPlaybackReducer(state.playback, {
        type: 'enqueue', action, board: event.reducedMotion ? null : state.board,
      }))
    }
    case 'player-connection-changed': {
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
        connectionGeneration: state.connectionGeneration + 1,
        error: 'Connection lost. Reconnecting… Your program was not resent.',
      }
    case 'reconnected':
      return { ...state, connected: true, error: null }
    case 'connect-error': {
      const message = connectErrors[event.message]
      return message ? { ...state, error: message } : state
    }
    case 'aborted':
      return {
        ...state,
        aborted: true,
        cardAwaitingPlayback: null,
        playback: { ...state.playback, rebootingRegister: null },
        rebootDecision: null,
        programmingTimer: { status: 'CLOSED' },
        error: 'This game has encountered an error and cannot continue.',
      }
    case 'won':
      if (event.payload.gameId !== state.assignment?.gameId || state.winner !== null) return state
              return {
        ...state,
        winner: { playerId: event.payload.playerId, username: event.payload.username },
        programmingTimer: { status: 'CLOSED' },
      }

    case 'reset':
      return createClientGameState()
    case 'joined': {
      const { result } = event
      const snapshot = result.state
      const awaitingRegister = snapshot.awaitingRegister
      const handVersion = result.hand.length > 0 ? 1 : 0
      const joined: ClientGameState = {
        ...createClientGameState(),
        connected: true,
        connectionGeneration: state.connectionGeneration,
        assignment: result.assignment,
        hand: result.hand,
        registers: result.program,
        handVersion,
        // After submitting, the hand is empty until the next round is dealt.
        handReady: snapshot.phase === 'PROGRAMMING' && (result.hand.length > 0 || result.programSubmitted),
        submission: result.programSubmitted ? 'accepted' : 'idle',
        phase: snapshot.phase,
        decisionGroup: result.decisionGroup ?? null,
        decisionPlayerId: snapshot.decisionPlayerId ?? null,
        cardAwaitingPlayback: awaitingRegister?.kind === 'card-choice' ? { ...awaitingRegister, handVersion } : null,
        programmingTimer: snapshot.programmingTimer,
        rebootDecision: snapshot.rebootDecision ?? null,
        paused: snapshot.paused,
        proposals: snapshot.proposals ?? [],
        aborted: snapshot.aborted,
        winner: snapshot.winner,
        error: snapshot.aborted ? 'This game has encountered an error and cannot continue.' : null,
        checkpointCount: snapshot.checkpointCount,
        players: snapshot.players.map((player) => ({
          playerId: player.playerId, username: player.username, connected: player.connected,
          robotId: snapshot.robots.find((robot) => robot.playerId === player.playerId)?.robotId ?? null,
          programSubmitted: player.programSubmitted,
          registers: player.registers,
        })),
        playbackRegisters: awaitingRegister?.kind === 'card-reboot' ? {
          handVersion,
          program: result.program,
          players: new Map(snapshot.players.map((player) => [player.playerId, player.registers])),
        } : null,
        playback: {
          ...createRobotPlaybackState(snapshot.robots, snapshot.players),
          rebootingRegister: awaitingRegister?.kind === 'card-reboot' ? { ...awaitingRegister, handVersion } : null,
        },
        board: createBoardFromSnapshot(snapshot.board, snapshot.antenna),
      }
      return joined.rebootDecision ? playRebootFall(joined, joined.rebootDecision, event.reducedMotion) : joined
    }
    case 'dealt': {
      const hand = event.hand
      if (!isHandEligible(state, hand) ||
        (state.phase === 'PROGRAMMING' && (state.handReady || state.pendingHand))) return state
      return finishPreviousRound(activateHand({
        ...state,
        phase: 'PROGRAMMING',
        handReady: false,
        pendingHand: hand,
        players: state.players.map((player) => ({
          ...player,
          programSubmitted: false,
          registers: [{ status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }],
        })),
      }))
    }
    case 'action': {
      const actionPlayerId = event.action.playerId
      const player = state.players.find((candidate) => candidate.robotId === event.action.robotId)
      // Keep pushes playable even if only a pushed robot is known; reveal only the actor's registers.
      if (event.action.gameId !== state.assignment?.gameId ||
          (player !== undefined && actionPlayerId !== player.playerId) ||
          !Number.isInteger(event.action.registerIndex) || event.action.registerIndex < 0 ||
          event.action.registerIndex >= REGISTER_COUNT ||
          !state.playback.robots.some((robot) => robot.robotId === event.action.robotId ||
            event.action.pushedRobots.some((pushed) => pushed.robotId === robot.robotId))) return state
      // Staged reboots already revealed the card. A reconnect can have an empty, cancelled program.
      const registers: [...PublicRegisters] | null = player && !event.action.rebootsStaged ? [...player.registers] : null
      if (registers) registers[event.action.registerIndex] = { status: 'REVEALED', instruction: event.action.instruction }
      const next = adoptPendingHand(state)
      const players = player && registers ? next.players.map((candidate) => candidate.playerId === player.playerId
        ? { ...candidate, registers } : candidate) : next.players
      const action = {
        ...event.action,
        startsStagedReboot: event.startsStagedReboot,
        handVersion: player ? next.handVersion : undefined,
        registers: {
          handVersion: next.handVersion,
          program: next.registers,
          players: new Map(players.map((candidate) => [candidate.playerId, candidate.registers])),
        },
      }
      return updatePlayback({
        ...next,
        phase: 'EXECUTING',
        handReady: false,
        pendingHand: null,
        players,
      }, robotPlaybackReducer(next.playback, {
        type: 'enqueue', action, board: event.reducedMotion ? null : state.board,
      }))
    }
    case 'advance':
    case 'complete':
      return activateHand(updatePlayback(
        state,
        robotPlaybackReducer(state.playback, { type: event.type }),
      ))
    case 'place': {
      if (!canProgram(state)) return state
      const card = state.hand.find((candidate) => candidate.id === event.cardId)
      if (!card) return state
      const registers = placeCard(state.registers, card, event.registerIndex)
      return registers === state.registers ? state : {
        ...state,
        registers,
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
    case 'program-finalized': {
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
    case 'timer-changed':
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
    registers[fromIndex] === null

  if (cannotMove) return registers

  return registers.map((registeredCard, index) => {
    if (index === fromIndex) return registers[toIndex]
    if (index === toIndex) return registers[fromIndex]
    return registeredCard
  })
}

// Checks whether every register is filled.
export function registersAreFilled(registers: Registers): boolean {
  return registers.length === REGISTER_COUNT && registers.every((card) => card !== null)
}
