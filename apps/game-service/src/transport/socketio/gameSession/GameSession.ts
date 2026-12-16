import type {
  GameInitialization, ProgramFinalized, PublicGameState, RobotDesignId, SubmitDecisions, User, VoteAction, Winner,
} from '@robo-rally/game-events'
import { err, ok, type Result } from 'neverthrow'
import type { GameSocketServer } from '@/transport/socketio/gameServer'
import type { Publish } from '@/transport/socketio/events'
import {
  GAME_PHASES, mergeProgress, NO_PROGRESS,
  type CardId, type CompletedProgram, type Game, type GameId, type GameProgress, type PhaseError, type Player, type PlayerId,
  type SubmitProgramError, type UpdateRegistersError, type UpgradeDoneError,
} from '@/domain/game/index'
import type { GameRepository } from '@/infra/GameRepository'
import {
  presentInitialization, presentProgrammingTimer, presentPublicGameState,
  presentWinner,
} from '@/transport/socketio/presenters/gamePresenter'
import { createActionScheduler, type ActionScheduler } from '@/transport/socketio/gameSession/actionScheduler'
import { createGameRecorder, type GameRecorder } from '@/transport/socketio/gameSession/gameRecorder'
import { createProgrammingTimer, type ProgrammingTimer, type ProgrammingTimerState } from '@/programmingTimer'
import { castVote, reconcileProposals, voteSummaries, type Voting, type VoteUpdate } from '@/transport/socketio/gameSession/voting'
import { logError } from '@/logger'
import { requireSocket } from '@/transport/socketio/connection/socketConnection'
import * as rooms from '@/transport/socketio/rooms'
import { Seats, type Seated, type SessionHandlers } from '@/transport/socketio/seats'

export const UNATTENDED_GRACE_MS = 5 * 60_000

type GameOccupant = { user: User; player: Player; colorHex: string; robotDesignId: RobotDesignId }

export type Seat = Seated<GameOccupant>

export type SeatAssignment = GameOccupant & { connectionId: string }

type SessionChange = { removedUserIds: string[]; announce: () => void }

export type ReattachedMembership = {
  initialization: GameInitialization
  announceReconnected: () => void
}

export type GameSessionHandlers = SessionHandlers & Readonly<{ onAdjourned?: () => void }>

export class GameSession {
  readonly io: GameSocketServer
  private readonly publish: Publish
  readonly game: Game
  readonly publicRoom: string
  private readonly seats = new Seats<GameOccupant>()
  private ballots: Voting<VoteAction> = []
  private unattendedTimer: ReturnType<typeof setTimeout> | undefined
  private onUnattended: (() => void) | undefined
  private onAdjourned: (() => void) | undefined
  private readonly actionScheduler: ActionScheduler
  private readonly programmingTimer: ProgrammingTimer
  private readonly recorder: GameRecorder
  private declaredWinner: Winner | null = null

  constructor(io: GameSocketServer, publish: Publish, game: Game, gameRepository: GameRepository, mapId: string) {
    this.io = io
    this.publish = publish
    this.game = game
    this.publicRoom = rooms.publicRoom(game.id)

    this.recorder = createGameRecorder({
      gameRepository, game, mapId, seats: () => this.seats.values(),
    })
    this.actionScheduler = createActionScheduler({
      publish, game,
      onWinnerDeclared: (playerId) => this.announceWinner(playerId),
      onRoundConcluded: () => this.recorder.saveState(),
      onAborted: () => this.recorder.saveAborted(),
      onProgrammingStarted: () => this.programmingTimer.reset(),
      onStop: () => this.programmingTimer.stop(),
    })
    this.programmingTimer = createProgrammingTimer({
      onExpire: () => this.onProgrammingExpired(),
      onChange: (timer) => this.onProgrammingTimerChanged(timer),
    })
  }

  private onProgrammingExpired(): void {
    if (this.game.aborted || this.game.winner !== undefined || this.seats.size === 0) {
      this.programmingTimer.stop()
      return
    }
    try {
      const completed = this.game.completePrograms()
      if (completed.isErr()) throw new Error(`Cannot complete programs: ${completed.error}`)
      for (const program of completed.value) {
        this.announceProgramFinalized(program, 'TIMEOUT')
      }
    } catch (error) {
      logError('Failed to complete programs at the deadline', error, { gameId: this.game.id, source: 'programmingTimer' })
      this.actionScheduler.stop()
      this.game.abort()
      this.ballots = []
      this.io.to(this.publicRoom).emit('game.aborted', { gameId: this.game.id })
      this.recorder.saveAborted()
    }
  }

  private onProgrammingTimerChanged(timer: ProgrammingTimerState): void {
    this.io.to(this.publicRoom).emit('program.timerChanged', presentProgrammingTimer(this.game.id, timer))
    if (timer.status !== 'CLOSED' || this.game.requireActive().isErr()
      || this.game.requirePhase(GAME_PHASES.ACTIVATION).isErr()) return
    this.actionScheduler.scheduleNextAction()
  }

  get gameId(): GameId {
    return this.game.id
  }

  playerRoom(playerId: string): string {
    return rooms.playerRoom(this.game.id, playerId)
  }

  dispose(): void {
    this.actionScheduler.stop()
    this.programmingTimer.stop()
    this.stopWaitingForAttendance()
  }

  setHandlers(handlers: GameSessionHandlers): void {
    this.onUnattended = handlers.onUnattended
    this.onAdjourned = handlers.onAdjourned
  }

  private reviewAttendance(): void {
    const unattended = this.seats.size > 0 && this.seats.allUnbound()
    if (!unattended) {
      this.stopWaitingForAttendance()
      return
    }
    if (this.unattendedTimer !== undefined || this.onUnattended === undefined) return
    const close = this.onUnattended
    this.unattendedTimer = setTimeout(() => {
      this.unattendedTimer = undefined
      try {
        close()
      } catch (error) {
        logError('Failed to close an unattended game', error, { gameId: this.game.id })
      }
    }, UNATTENDED_GRACE_MS).unref()
  }

  private stopWaitingForAttendance(): void {
    clearTimeout(this.unattendedTimer)
    this.unattendedTimer = undefined
  }

  // Recorded when the win is declared: the winner may leave before anyone asks.
  private announceWinner(playerId: PlayerId): void {
    const seat = this.seats.values().find(({ player }) => player.id === playerId)
    this.declaredWinner = presentWinner(playerId, seat?.user.username ?? '')
    this.io.to(this.publicRoom).emit('game.won', { gameId: this.game.id, ...this.declaredWinner })
    this.recorder.saveFinished(playerId)
  }

  publicState(): PublicGameState {
    return presentPublicGameState(this.game, this.programmingTimer.state(), this.seats.values(), this.declaredWinner, voteSummaries(this.ballots))
  }

  private announceProgramFinalized(program: CompletedProgram, reason: ProgramFinalized['reason']): void {
    this.publish({
      kind: 'programFinalized',
      gameId: this.gameId, program, reason, registers: this.game.registerViewsFor(program.playerId),
    })
  }

  private publishVotes(): void {
    this.publish({ kind: 'votesChanged', gameId: this.gameId, proposals: voteSummaries(this.ballots) })
  }

  private refreshProposals(leaving?: Seat): SessionChange {
    const kicks = reconcileProposals(this.ballots, 'KICK_DISCONNECTED_PLAYER', this.disconnectProposals(leaving))
    const adjourns = reconcileProposals(kicks.ballots, 'ADJOURN_GAME', this.adjournProposals(leaving))
    return this.applyVoteActions({
      ballots: adjourns.ballots,
      passed: [...kicks.passed, ...adjourns.passed],
      shouldPublishVotes: kicks.shouldPublishVotes || adjourns.shouldPublishVotes,
    }, leaving)
  }

  private adjournProposals(leaving?: Seat) {
    const remaining = this.seats.values().filter((seat) => seat !== leaving)
    const eligibleVoters = new Set(remaining.filter((seat) => seat.connectionId !== null).map(({ player }) => player.id))
    return [{
      key: 'adjourn',
      action: { kind: 'ADJOURN_GAME' as const },
      eligibleVoters,
      votesRequired: eligibleVoters.size,
      isOpen: () => {
        const state = this.game.requireActive()
        return state.isOk() || (state.isErr() && state.error === 'GAME_PAUSED')
      },
    }]
  }

  private disconnectProposals(leaving?: Seat) {
    const remaining = this.seats.values().filter((seat) => seat !== leaving)
    const eligibleVoters = new Set(remaining.filter((seat) => seat.connectionId !== null).map(({ player }) => player.id))
    const votesRequired = Math.ceil(2 * eligibleVoters.size / 3)
    return remaining.map((seat) => ({
      key: seat.player.id,
      action: { kind: 'KICK_DISCONNECTED_PLAYER' as const, targetPlayerId: seat.player.id },
      eligibleVoters, votesRequired,
      isOpen: () => this.game.paused && seat.connectionId === null,
    }))
  }

  castVote(player: Player, proposalId: string, inFavour: boolean): Result<SessionChange | null, 'PROPOSAL_CLOSED'> {
    return castVote(this.ballots, player.id, proposalId, inFavour).map((update) => {
      if (update.passed.length > 0) return this.applyVoteActions(update)
      this.ballots = update.ballots
      if (update.shouldPublishVotes) this.publishVotes()
      return null
    })
  }

  private applyVoteActions({ ballots, passed, shouldPublishVotes }: VoteUpdate<VoteAction>, leaving?: Seat): SessionChange {
    this.ballots = ballots
    const departures = leaving ? [leaving] : []
    let adjourning = false
    for (const action of passed) {
      const { kind } = action
      switch (kind) {
        case 'KICK_DISCONNECTED_PLAYER': {
          const target = this.seats.values().find(({ player }) => player.id === action.targetPlayerId)
          if (target && target.connectionId === null) departures.push(target)
          break
        }
        case 'ADJOURN_GAME':
          adjourning = true
          break
        default:
          kind satisfies never
      }
    }
    const departed = departures.length > 0 ? this.removeSeats(departures, shouldPublishVotes) : {
      removedUserIds: [],
      announce: () => {
        if (shouldPublishVotes) this.publishVotes()
      },
    }
    if (!adjourning) return departed
    return {
      removedUserIds: departed.removedUserIds,
      announce: () => {
        try {
          departed.announce()
        } finally {
          this.adjourn()
        }
      },
    }
  }

  requireActiveSeat(userId: string, connectionId: string): Result<Seat, 'NOT_A_MEMBER'> {
    return this.seats.requireActiveSeat(userId, connectionId)
  }

  private expireProgrammingIfDue(): Result<void, 'WRONG_PHASE'> {
    if (this.game.requireActive().isErr()) return ok(undefined)

    const expired = this.programmingTimer.expireIfDue()
    // Let the game operation report GAME_ABORTED if automatic completion failed.
    if (this.game.aborted) return ok(undefined)

    return expired ? err('WRONG_PHASE') : ok(undefined)
  }

  private noteProgramSubmitted(): void {
    if (!this.closeTimerIfRoundConcluded()) this.programmingTimer.start()
  }

  submitProgram(player: Player, cardIds: readonly CardId[]): Result<() => void, SubmitProgramError> {
    return this.expireProgrammingIfDue()
      .andThen(() => this.game.submitProgram(player.id, cardIds))
      .map((program) => () => {
        this.announceProgramFinalized(program, 'SUBMITTED')
        this.noteProgramSubmitted()
      })
  }

  submitDecisions(playerId: PlayerId, choice: SubmitDecisions): Result<() => void, PhaseError | 'INVALID_DECISIONS'> {
    return this.game.submitDecisions(playerId, choice)
      .map((completed) => () => this.actionScheduler.scheduleNextAction(completed))
  }

  markUpgradeDone(playerId: PlayerId): Result<() => void, UpgradeDoneError> {
    return this.game.markUpgradeDone(playerId).map((progress) => () => {
      this.io.to(this.publicRoom).emit('upgrade.playerDone', { gameId: this.game.id, playerId })
      this.actionScheduler.announceProgress(progress)
    })
  }

  updateRegisters(player: Player, cardIds: readonly (CardId | null)[]): Result<() => void, UpdateRegistersError> {
    return this.expireProgrammingIfDue()
      .andThen(() => this.game.updateRegisters(player.id, cardIds))
      .map(() => () => {
        this.publish({
          kind: 'registersChanged',
          gameId: this.gameId, playerId: player.id, registers: this.game.registerViewsFor(player.id),
        })
      })
  }

  private closeTimerIfRoundConcluded(): boolean {
    const concluded = this.game.requirePhase(GAME_PHASES.ACTIVATION).isOk()
    if (concluded) this.programmingTimer.close()
    return concluded
  }

  /** Whether a different connection of this user holds their seat. */
  heldByAnotherConnection(userId: string, connectionId: string): boolean {
    return this.seats.boundElsewhere(userId, connectionId)
  }

  private adjourn(): void {
    this.io.to(this.publicRoom).emit('game.adjourned', { gameId: this.game.id })
    for (const seat of this.seats.values()) {
      const socket = this.seats.requireConnectionId(seat.user.userId)
        .andThen((connectionId) => requireSocket(this.io, connectionId))
      if (socket.isOk()) for (const room of this.roomsFor(seat.user.userId)) void socket.value.leave(room)
    }
    this.onAdjourned?.()
  }

  /** The session's rooms this user belongs in, empty when they have no seat. */
  roomsFor(userId: string): string[] {
    const seat = this.seats.get(userId)
    return seat ? [this.publicRoom, this.playerRoom(seat.player.id)] : []
  }

  get memberUserIds(): readonly string[] {
    return this.seats.values().map(({ user }) => user.userId)
  }

  get seatCount(): number {
    return this.seats.size
  }

  reconnect(userId: string, connectionId: string): void {
    const bound = this.seats.bind(userId, connectionId)
    if (bound.isErr() || !bound.value.reconnected) return
    this.reviewAttendance()
    const announceResumed = this.resumeUnlessStillDisconnected()
    const votes = this.refreshProposals()
    announceResumed()
    votes.announce()
    this.notifyReconnected(bound.value.seat.player)
  }

  markDisconnected(userId: string, connectionId: string): SessionChange | undefined {
    const result = this.requireActiveSeat(userId, connectionId)
    if (result.isErr()) return
    const seat = result.value

    this.seats.connectionLost(seat.user.userId)
    this.reviewAttendance()
    this.game.pause()
    const change = this.refreshProposals()
    const paused = this.game.paused
    return {
      removedUserIds: change.removedUserIds,
      announce: () => {
        try {
          this.publish({
            kind: 'playerConnectionChanged',
            gameId: this.gameId, playerId: seat.player.id, connected: false, paused,
          })
        } finally {
          change.announce()
        }
      },
    }
  }

  attach(assignments: readonly SeatAssignment[]): void {
    for (const assignment of assignments) this.seats.add(assignment)
    this.recorder.saveState()
    this.refreshProposals()
  }

  announceStarted(): void {
    const state = this.publicState()
    for (const { player } of this.seats.values()) {
      this.io.to(this.playerRoom(player.id)).emit('game.started', {
        initialization: presentInitialization(this.game, player, state),
      })
    }
  }

  leave(userId: string, connectionId: string): Result<SessionChange, 'NOT_A_MEMBER'> {
    return this.requireActiveSeat(userId, connectionId).map((seat) => this.refreshProposals(seat))
  }

  private removeSeats(seats: Seat[], shouldPublishVotes: boolean): SessionChange {
    let progress: GameProgress = NO_PROGRESS
    let announceResumed: (() => void) | undefined
    for (const { user, player, connectionId } of seats) {
      const removal = this.game.removePlayer(player.id)
      progress = mergeProgress(progress, removal)
      this.seats.remove(user.userId)
      this.recorder.markPlayerLeft(player.id)
      if (connectionId === null) announceResumed = this.resumeUnlessStillDisconnected()
    }
    this.reviewAttendance()
    if (this.seats.size === 0) this.recorder.saveAbandoned()

    // The handler clears all removed memberships before publishing the departures.
    const announce = () => {
      try {
        for (const { player, connectionId } of seats) {
          this.publish({
            kind: 'playerLeft',
            gameId: this.gameId, playerId: player.id, robotId: player.robot.id,
            ...(connectionId === null && { paused: this.game.paused }),
          })
        }
        if (shouldPublishVotes) this.publishVotes()
      } finally {
        this.actionScheduler.scheduleNextAction()
        this.closeTimerIfRoundConcluded()
        if (announceResumed) announceResumed()
        else this.actionScheduler.announceProgress(progress)
      }
    }
    return { removedUserIds: seats.map(({ user }) => user.userId), announce }
  }

  reattach(userId: string, connectionId: string): Result<ReattachedMembership, 'ALREADY_HAS_MEMBERSHIP' | 'INTERNAL_ERROR'> {
    const bound = this.seats.bind(userId, connectionId)
    if (bound.isErr()) return err(bound.error)
    const { seat, reconnected } = bound.value
    this.reviewAttendance()

    const previousBallots = this.ballots
    const wasPaused = this.game.paused
    try {
      const announceResumed = this.resumeUnlessStillDisconnected()
      const votes = reconnected ? this.refreshProposals() : undefined
      const initialization = presentInitialization(this.game, seat.player, this.publicState())
      return ok({
        initialization,
        announceReconnected: () => {
          announceResumed()
          votes?.announce()
          if (reconnected) this.notifyReconnected(seat.player)
        },
      })
    } catch (error) {
      logError('Failed to reattach game membership', error, { command: 'membership.get', gameId: this.game.id })
      this.ballots = previousBallots
      if (reconnected) this.seats.connectionLost(userId)
      this.reviewAttendance()
      if (wasPaused) this.game.pause()
      return err('INTERNAL_ERROR')
    }
  }

  private resumeUnlessStillDisconnected(): () => void {
    if (this.anyDisconnected()) return () => {}
    const result = this.game.resume()
    if (result.isErr()) return () => {}
    return () => this.actionScheduler.announceProgress(result.value)
  }

  private notifyReconnected(player: Player): void {
    this.publish({
      kind: 'playerConnectionChanged',
      gameId: this.gameId, playerId: player.id, connected: true, paused: this.game.paused,
    })
    this.io.to(this.playerRoom(player.id)).emit('program.timerChanged', presentProgrammingTimer(this.game.id, this.programmingTimer.state()))
    this.actionScheduler.scheduleNextAction()
  }

  private anyDisconnected(): boolean {
    return this.seats.anyUnbound()
  }
}
