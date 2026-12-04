import { randomUUID } from 'node:crypto'
import { err, ok, type Result } from 'neverthrow'
import type { Board } from '@/domain/game/board/Board'
import { effects, isDamageInstruction, type CardDecision, type DamageDecision, type DamageInstruction, type DecisionGroup, type RebootDecision, type Instruction, type ResolvedInstruction, type RobotSpriteId, type SubmitDecisions } from '@robo-rally/game-events'
import { captureEnvironmentSnapshot, environmentStepsFor, type EnvironmentChanges, type EnvironmentRobotState } from '@/domain/game/environment'
import { Card } from '@/domain/game/Card'
import { DAMAGE_CARD_COUNT, DamageSupply } from '@/domain/game/DamageSupply'
import { Deck } from '@/domain/game/Deck'
import type { GameSnapshot } from '@/domain/game/GameSnapshot'
import type { CardId, GameId, PlayerId, RobotId } from '@/domain/game/ids'
import { Player } from '@/domain/game/Player'
import { REGISTER_COUNT, type RegisterView } from '@/domain/game/Registers'
import { Robot, ROBOT_COLOURS } from '@/domain/game/Robot'
import { RobotPlacements } from '@/domain/game/RobotPlacements'
import { Roster } from '@/domain/game/Roster'
import { Direction, neighbour, opposite, orientationOf, samePosition, type Position } from '@/domain/game/spatial'
import { RebootTile } from '@/domain/game/board/Tile'
import { PositiveInteger, UnsignedInteger } from '@/numbers'
import {
  GameLifecycle,
  type AbortError,
  type GamePhase,
  type PauseError,
  type PhaseError,
  type ResumeError,
} from '@/domain/game/GameLifecycle'

export type { GamePhase, PauseError, ResumeError, AbortError, PhaseError }

export type RobotActionResult = Readonly<{
  robotId: RobotId
  card: Card
  resolvedInstruction: ResolvedInstruction | undefined
  position: Position
  direction: Direction
}>

// One robot rebooting during an action. fellAt can be just outside the board.
export type RebootResult = Readonly<{
  robotId: RobotId
  fellAt: Position
  landedAt: Position
  direction?: Direction
  cause?: 'WORM'
  clearance?: Readonly<{ robotId: RobotId; from: Position; to: Position; direction: Direction }>
}>

type CardMovement = { reboots: RebootResult[]; beforeFall?: Position }

type StagedReboot = { group: DecisionGroup; result: RebootResult }

type PendingRebootAction = {
  step: ResolvedActivationStep
  startedAction?: StartedAction
  before: ReadonlyMap<RobotId, Readonly<{ position: Position; direction: Direction }>>
  reboots: StagedReboot[]
}

// What an activation step changed about the game as a whole. declaredWinner is
// set by the one step that wins the game, so callers act on it without polling.
export type ActivationProgress = Readonly<{
  roundConcluded: boolean
  declaredWinner: PlayerId | null
}>

const NO_PROGRESS: ActivationProgress = Object.freeze({ roundConcluded: false, declaredWinner: null })

export type NextActionResult = ActivationProgress & Readonly<{
  playerId: PlayerId
  registerIndex: number
  rebootsStaged?: true
  action: RobotActionResult
  pushedRobots: readonly Readonly<{
    robotId: RobotId
    position: Position
    direction: Direction
  }>[]
  // Every reboot the action caused, in the order it happened.
  reboots: readonly RebootResult[]
}>

type ConveyorChanges = Extract<EnvironmentChanges, { kind: 'CONVEYORS' }>
type AppliedEnvironmentChanges =
  | Exclude<EnvironmentChanges, ConveyorChanges>
  | Readonly<{ kind: 'CONVEYORS'; robots: readonly EnvironmentRobotState[]; reboots: readonly RebootResult[] }>

type EnvironmentProgress = { stepIndex: number; rebooted?: Set<RobotId> }

export type EnvironmentStepResult = AppliedEnvironmentChanges & ActivationProgress
export type StartedAction = NextActionResult | Extract<EnvironmentStepResult, { kind: 'CONVEYORS' }>

type ResolvedActivationStep =
  | Readonly<{ type: 'robot'; result: NextActionResult }>
  | Readonly<{ type: 'environment'; result: EnvironmentStepResult }>

export type ActivationStep = ResolvedActivationStep | Readonly<{ type: 'reboot'; result: ActivationProgress; startedAction?: StartedAction }>

export type AddPlayerError = 'NO_SPAWN_AVAILABLE'

export type SubmitProgramError =
  | PhaseError
  | 'PLAYER_NOT_IN_GAME'
  | 'ALREADY_SUBMITTED'
  | 'INVALID_PROGRAM'

export type UpdateRegistersError = SubmitProgramError

export type CompletedProgram = Readonly<{
  playerId: PlayerId
  cards: readonly Card[]
}>


export type PlayerPlacement = Readonly<{
  player: Player
  position: Position
}>

export type GameOptions = Readonly<{
  board: Board
  players: readonly PlayerPlacement[]
  // Composition of each private deck created by addPlayer.
  deck: readonly Instruction[]
  name: string
}>

type RegisterInstruction = Exclude<Instruction, 'AGAIN' | 'REPEAT_ROUTINE'>
type ActivationInstruction = Exclude<RegisterInstruction, DamageInstruction>

type ChoiceRequest = Readonly<{
  playerId: PlayerId
  choice: Omit<CardDecision, 'id' | 'registerIndex'> | Omit<DamageDecision, 'id' | 'registerIndex'>
}>
type Resolution<T> = Generator<ChoiceRequest, T, string>
type ResolvingStep = {
  iterator: Resolution<ActivationStep>
  actorId?: PlayerId
  before?: PendingRebootAction['before']
  choice?: { group: DecisionGroup; answer?: string }
  ready?: ActivationStep
}

export class Game {
  readonly id: GameId
  readonly name: string
  readonly board: Board
  private readonly robotPlacements: RobotPlacements
  private readonly roster: Roster
  private readonly deck: readonly Instruction[]
  private readonly lifecycle = new GameLifecycle('programming')
  private registerIndex = 0
  #completedRounds = 0
  private resolution: ResolvingStep | null = null
  private readonly damageSupply = new DamageSupply()
  private readonly startPositions = new Map<RobotId, Position>()
  private environment: EnvironmentProgress | null = null
  private pendingRebootAction: PendingRebootAction | null = null
  private readonly submittedPlayerIds = new Set<PlayerId>()
  private readonly activatedRobotIds = new Set<RobotId>()
  private readonly cancelledRobotIds = new Set<RobotId>()

  constructor({
    board,
    players,
    deck,
    name,
  }: GameOptions) {
    if (deck.length < REGISTER_COUNT) {
      throw new RangeError('The deck must contain at least five cards')
    }

    this.id = randomUUID()
    this.board = board
    this.robotPlacements = new RobotPlacements(board)
    this.name = name
    this.roster = new Roster(players.map(({ player }) => player))
    this.deck = [...deck]
    for (const { player, position } of players) {
      this.robotPlacements.place(player.robot.id, position)
      this.startPositions.set(player.robot.id, position)
    }
    this.dealInitialHands()
  }

  get lastActivePhase(): GamePhase {
    return this.lifecycle.lastPhase
  }

  get currentRegister(): number {
    return this.registerIndex
  }

  get completedRounds(): number {
    return this.#completedRounds
  }

  get snapshot(): GameSnapshot {
    if (this.winner === undefined && this.roster.players.some((player) => player.registers.slots.some((card) => card !== null))) {
      throw new Error('Cannot snapshot a game while cards sit in registers')
    }
    return {
      completedRounds: this.#completedRounds,
      damageSupply: this.damageSupply.snapshot,
      players: this.roster.players.map((player) =>
        player.snapshot(this.robotPlacements.positionOf(player.robot.id))),
    }
  }

  private get nextReboot(): StagedReboot | undefined {
    return this.pendingRebootAction?.reboots.find(({ result }) => result.direction === undefined)
  }

  get pendingDecisions(): DecisionGroup | null {
    const choice = this.resolution?.choice
    return this.nextReboot?.group ?? (choice?.answer === undefined ? choice?.group ?? null : null)
  }

  get players(): readonly Player[] {
    return Object.freeze([...this.roster.players])
  }

  requirePhase(phase: GamePhase): Result<void, PhaseError> {
    return this.lifecycle.requirePhase(phase)
  }

  get paused(): boolean {
    return this.lifecycle.isPaused
  }

  get aborted(): boolean {
    return this.lifecycle.isAborted
  }

  get winner(): PlayerId | undefined {
    return this.lifecycle.winnerId
  }

  pause(): Result<void, PauseError> {
    return this.lifecycle.pause()
  }

  resume(): Result<ActivationProgress, ResumeError> {
    return this.lifecycle.resume().map(() => {
      this.recheckProgrammingPhase()
      return this.resolution ? NO_PROGRESS : this.recheckActivationPhase()
    })
  }

  abort(): Result<void, AbortError> {
    return this.lifecycle.abort().map(() => {
      this.resolution = null
      this.pendingRebootAction = null
    })
  }

  hasSubmittedProgram(playerId: PlayerId): boolean {
    return this.submittedPlayerIds.has(playerId)
  }

  getRobotPosition(robotId: RobotId): Position {
    return this.robotPlacements.positionOf(robotId)
  }

  robotSnapshot(robot: Robot): { position: Position; direction: Direction } {
    const pending = this.pendingRebootAction
    const landed = pending?.reboots.findLast(({ result }) => result.direction !== undefined &&
      (result.robotId === robot.id || result.clearance?.robotId === robot.id))?.result
    if (landed?.robotId === robot.id) return { position: landed.landedAt, direction: landed.direction! }
    if (landed?.clearance) return { position: landed.clearance.to, direction: landed.clearance.direction }
    const started = pending?.startedAction
    const visible = started && ('kind' in started
      ? started.robots.find(({ robotId }) => robotId === robot.id)
      : started.action.robotId === robot.id ? started.action : started.pushedRobots.find(({ robotId }) => robotId === robot.id))
    if (visible) return { position: visible.position, direction: visible.direction }
    return pending?.before.get(robot.id) ?? this.resolution?.before?.get(robot.id) ?? { position: this.getRobotPosition(robot.id), direction: robot.direction }
  }

  registerViewsFor(player: Player): readonly RegisterView[] {
    return player.registers.publicView(
      this.registerIndex,
      this.activatedRobotIds.has(player.robot.id) || this.resolution?.actorId === player.id,
    )
  }

  private findSpawn(): Result<Position, 'NO_SPAWN_AVAILABLE'> {
    const free = this.board.startTiles.filter((position) => this.robotPlacements.occupantAt(position) === undefined)
    if (free.length === 0) return err('NO_SPAWN_AVAILABLE')
    return ok({ ...free[0] })
  }

  private nextAvailableColour(): string {
    return ROBOT_COLOURS.find((colour) => !this.roster.players.some((player) => player.robot.colour === colour))
      ?? ROBOT_COLOURS[this.roster.players.length % ROBOT_COLOURS.length]
  }

  addPlayer(robotSpriteId: RobotSpriteId, colour?: string): Result<Player, AddPlayerError> {
    const assignedColour = colour ?? this.nextAvailableColour()
    return this.findSpawn().map((position) => {
      const robot = new Robot(randomUUID(), Direction.NORTH, assignedColour, robotSpriteId)
      const player = new Player(randomUUID(), robot, Deck.fromTemplate(this.deck))
      player.drawHand()
      this.robotPlacements.place(robot.id, position)
      this.startPositions.set(robot.id, position)
      this.roster.add(player)
      return player
    })
  }

  removePlayer(playerId: PlayerId): ActivationProgress {
    const removed = this.roster.remove(playerId)
    if (removed.isErr()) return NO_PROGRESS
    const player = removed.value
    this.robotPlacements.remove(player.robot.id)
    this.startPositions.delete(player.robot.id)
    this.submittedPlayerIds.delete(playerId)
    this.activatedRobotIds.delete(player.robot.id)
    this.cancelledRobotIds.delete(player.robot.id)
    const choice = this.resolution?.choice
    if (choice?.group.playerId === playerId && choice.answer === undefined) choice.answer = ''
    for (const instruction of player.heldDamage) this.damageSupply.replenish(instruction)
    if (this.pendingRebootAction) {
      this.pendingRebootAction.reboots = this.pendingRebootAction.reboots.filter(
        ({ group, result }) => group.playerId !== playerId || result.direction !== undefined,
      )
      if (this.roster.players.length === 0) this.pendingRebootAction = null
    }
    const progress = this.resolution ? NO_PROGRESS : this.recheckActivationPhase()
    this.recheckProgrammingPhase()
    return progress
  }

  private checkCanSubmitProgram(
    playerId: PlayerId,
  ): Result<Player, Exclude<SubmitProgramError, 'INVALID_PROGRAM'>> {
    return this.requirePhase('programming')
      .andThen(() => this.roster.getPlayer(playerId))
      .andThen((player) => this.submittedPlayerIds.has(player.id) ? err('ALREADY_SUBMITTED') : ok(player))
  }

  private checkProgram(player: Player, cardIds: readonly CardId[]): Result<readonly Card[], 'INVALID_PROGRAM'> {
    if (cardIds.length !== REGISTER_COUNT || new Set(cardIds).size !== REGISTER_COUNT) {
      return err('INVALID_PROGRAM')
    }
    const hand = new Map(player.hand.map((card) => [card.id, card]))
    const program = cardIds.map((id) => hand.get(id))
    if (!program.every((card): card is Card => card !== undefined) || program[0].instruction === 'AGAIN') {
      return err('INVALID_PROGRAM')
    }
    return ok(program)
  }

  submitProgram(playerId: PlayerId, cardIds: readonly CardId[]): Result<CompletedProgram, SubmitProgramError> {
    return this.checkCanSubmitProgram(playerId).andThen((player) =>
      this.checkProgram(player, cardIds).map((program) => {
        this.applyProgram(player, program)
        return { playerId: player.id, cards: program }
      }),
    )
  }

  private applyProgram(player: Player, program: readonly Card[]): void {
    player.updateRegisters(program)
    // Programmed cards stay out of both piles until the round ends.
    player.discard(player.hand.filter((card) => !program.includes(card)))
    player.clearHand()
    this.submittedPlayerIds.add(player.id)
    this.recheckProgrammingPhase()
  }

  completePrograms(): Result<readonly CompletedProgram[], SubmitProgramError> {
    const phase = this.requirePhase('programming')
    if (phase.isErr() && (phase.error !== 'GAME_PAUSED' || this.lastActivePhase !== 'programming')) {
      return err(phase.error)
    }

    // The deadline can finalize programs while gameplay remains paused.
    const validatedPrograms: { player: Player; cards: readonly Card[] }[] = []
    for (const player of this.players) {
      if (this.submittedPlayerIds.has(player.id)) continue
      const slots = [...player.registers.slots]
      if (slots[0]?.instruction === 'AGAIN') slots[0] = null
      const selectedIds = new Set(slots.map((card) => card?.id))
      const available = player.hand.filter((card) => !selectedIds.has(card.id))
      if (!slots[0]) {
        const first = available.findIndex(({ instruction }) => instruction !== 'AGAIN')
        if (first >= 0) {
          slots[0] = available.splice(first, 1)[0]
        } else {
          const selected = slots.findIndex((card) => card !== null && card.instruction !== 'AGAIN')
          if (selected < 0) return err('INVALID_PROGRAM')
          slots[0] = slots[selected]
          slots[selected] = null
        }
      }
      const cards = slots.map((card) => card ?? available.shift())
      if (!cards.every((card): card is Card => card !== undefined)) return err('INVALID_PROGRAM')
      const checked = this.checkProgram(player, cards.map((card) => card.id))
      if (checked.isErr()) return err(checked.error)
      validatedPrograms.push({ player, cards: checked.value })
    }

    // Validate every completion before submitting any of them.
    for (const { player, cards } of validatedPrograms) {
      this.applyProgram(player, cards)
    }
    return ok(validatedPrograms.map(({ player, cards }) => ({ playerId: player.id, cards })))
  }

  updateRegisters(playerId: PlayerId, cardIds: readonly (CardId | null)[]): Result<void, UpdateRegistersError> {
    return this.checkCanSubmitProgram(playerId).andThen((player) => {
      const selectedIds = cardIds.filter((id) => id !== null)
      const hand = new Map(player.hand.map((card) => [card.id, card]))
      if (cardIds.length !== 5 || new Set(selectedIds).size !== selectedIds.length ||
          selectedIds.some((id) => !hand.has(id))) {
        return err('INVALID_PROGRAM')
      }
      const program: readonly (Card | null)[] = cardIds.map((id) => id === null ? null : hand.get(id)!)
      if (program[0]?.instruction === 'AGAIN') return err('INVALID_PROGRAM')
      player.updateRegisters(program)
      return ok(undefined)
    })
  }

  private recheckProgrammingPhase(): void {
    if (
      this.requirePhase('programming').isOk() &&
      this.players.length > 0 &&
      this.players.every((player) => this.submittedPlayerIds.has(player.id))
    ) {
      this.startActivationPhase()
    }
  }

  get hasPendingEnvironment(): boolean {
    return this.environment !== null
  }

  private recheckActivationPhase(): ActivationProgress {
    if (this.requirePhase('activation').isErr()) {
      return NO_PROGRESS
    }
    if (this.roster.players.length === 0) return this.concludeRegister()
    if (!this.hasPendingEnvironment && this.roster.players.every(({ robot }) =>
      this.activatedRobotIds.has(robot.id) || this.cancelledRobotIds.has(robot.id))) {
      this.environment = { stepIndex: 0 }
    }
    return NO_PROGRESS
  }

  executeNextStep(): ActivationStep {
    if (!this.resolution && this.pendingRebootAction) return this.continueRebootAction(this.pendingRebootAction)
    const group = this.prepareNextDecisions()
    if (group?.decisions[0].kind === 'card') throw new Error('An interactive card requires a choice before execution')
    if (group) throw new Error('A damage card requires a choice before execution')
    const step = this.resolution?.ready
    if (!step) throw new Error('Game is not executing')
    this.resolution = null
    return step
  }

  private *resolveStep(player: Player | undefined): Resolution<ActivationStep> {
    const before = new Map(this.roster.players.map(({ robot }) => [robot.id, this.robotSnapshot(robot)]))
    const environment = this.environment
    if (environment === null) {
      if (!player) throw new Error('No robots remain to activate')
      const movement: CardMovement = { reboots: [] }
      const result = yield* this.resolveRobotAction(player, movement)
      return yield* this.prepareReboots({ type: 'robot', result }, before, movement.beforeFall)
    }

    const steps = environmentStepsFor(this.board)
    const snapshot = captureEnvironmentSnapshot(this.board, this.robotPlacements, this.roster.players, this.cancelledRobotIds)
    const changes = steps[environment.stepIndex](snapshot, this.board, environment.rebooted)
    let applied: AppliedEnvironmentChanges
    switch (changes.kind) {
      case 'CONVEYORS':
        applied = this.applyConveyors(changes, environment)
        break
      case 'GEARS':
        this.applyGears(changes.robots)
        applied = changes
        break
      case 'LASERS':
        applied = changes
        break
      case 'ROBOT_LASERS':
        for (const { robotId } of changes.beams) {
          if (robotId === undefined) continue
          const target = this.roster.getOwner(robotId)
          if (target.isOk()) yield* this.awardDamage(target.value, 'SPAM', 1)
        }
        applied = changes
        break
      case 'CHECKPOINTS':
        this.applyCheckpoints(changes.checkpointProgress)
        applied = changes
        break
    }

    environment.stepIndex++
    const progress = environment.stepIndex === steps.length
      ? this.concludeRegister() : NO_PROGRESS
    return yield* this.prepareReboots(
      { type: 'environment', result: { ...applied, ...progress } }, before,
      changes.kind === 'CONVEYORS' ? changes : undefined,
    )
  }

  private applyConveyors(changes: ConveyorChanges, environment: EnvironmentProgress) {
    const reboots: RebootResult[] = []
    this.robotPlacements.moveSimultaneously(changes.robots)
    // Assign reboot destinations in fall-square reading order.
    const arrivals = [...changes.robots].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
    for (const { robotId, position, direction, travelDirection } of arrivals) {
      const robot = this.roster.requireOwner(robotId).robot
      robot.turn(direction - robot.direction)
      this.resolveMovementEntry(robot, position, neighbour(position, opposite(travelDirection)), reboots)
    }

    if (reboots.length > 0) {
      const rebooted = environment.rebooted ??= new Set()
      for (const { robotId } of reboots) rebooted.add(robotId)
    }
    const movedIds = new Set(changes.robots.map(({ robotId }) => robotId))
    for (const { clearance } of reboots) {
      if (clearance) movedIds.add(clearance.robotId)
    }
    const robots = [...movedIds].map((robotId) => ({
      robotId, ...this.robotSnapshot(this.roster.requireOwner(robotId).robot),
    }))
    return { kind: changes.kind, robots, reboots }
  }

  private *prepareReboots(
    step: ResolvedActivationStep, before: PendingRebootAction['before'], movement?: Position | ConveyorChanges,
  ): Resolution<ActivationStep> {
    if (!('reboots' in step.result) || step.result.reboots.length === 0) return step
    this.resolution!.before = before
    for (const { robotId, cause } of step.result.reboots) {
      const owner = this.roster.getOwner(robotId)
      if (owner.isOk()) yield* this.awardDamage(owner.value, 'SPAM', 2)
      if (cause === 'WORM') this.damageSupply.replenish(cause)
    }
    return this.stageReboots(step, before, movement)
  }

  private stageReboots(
    step: ResolvedActivationStep, before: PendingRebootAction['before'], movement?: Position | ConveyorChanges,
  ): ActivationStep {
    const reboots = 'reboots' in step.result
      ? step.result.reboots.filter(({ robotId }) => this.roster.getOwner(robotId).isOk()) : []
    if (!reboots.length) return step
    const first = reboots[0]
    const facing = before.get(first.robotId)?.direction
    // Conveyor arrivals are the positions before reboot placement and pad clearance.
    const startedAction: StartedAction | undefined = movement && ('kind' in movement
      ? { ...movement, reboots: [], ...NO_PROGRESS }
      : step.type === 'robot' ? {
        ...step.result, action: { ...step.result.action, position: movement }, reboots: [],
        pushedRobots: first.robotId !== step.result.action.robotId && facing !== undefined
          ? [{ robotId: first.robotId, position: first.fellAt, direction: facing }] : [],
      } : undefined)
    this.pendingRebootAction = {
      step, before, startedAction,
      reboots: reboots.map((result) => {
        const { robotId, fellAt } = result
        const { id: playerId, robot } = this.roster.requireOwner(robotId)
        const decision: RebootDecision = {
          id: randomUUID(), kind: 'reboot', registerIndex: this.registerIndex, robotId, fellAt,
          orientation: orientationOf(robot.direction), options: ['NORTH', 'EAST', 'SOUTH', 'WEST'],
        }
        return { result, group: { id: decision.id, playerId, decisions: [decision] } }
      }),
    }
    return { type: 'reboot', result: NO_PROGRESS, startedAction }
  }

  private finishReboot(playerId: PlayerId, direction: Direction): RebootResult {
    const pending = this.pendingRebootAction!
    const reboot = this.nextReboot!
    const robot = this.roster.requirePlayer(playerId).robot
    robot.turn(direction - robot.direction)
    const clearance = reboot.result.clearance
    const chosenFacing = clearance && pending.reboots.findLast(({ result }) =>
      result.robotId === clearance.robotId && result.direction !== undefined)?.result.direction
    reboot.result = {
      ...reboot.result,
      direction,
      ...(clearance && { clearance: { ...clearance, direction: chosenFacing ?? clearance.direction } }),
    }
    return reboot.result
  }

  private continueRebootAction(pending: PendingRebootAction): ActivationStep {
    if (this.nextReboot) return { type: 'reboot', result: NO_PROGRESS }
    this.pendingRebootAction = null
    const { step } = pending
    const robots = new Map(this.players.map(({ robot }) => [robot.id, robot]))
    const reboots = pending.reboots.map(({ result }) => result).filter(({ robotId }) => robots.has(robotId))
    if (step.type === 'environment') {
      if (step.result.kind !== 'CONVEYORS') return step
      return {
        type: 'environment',
        result: {
          ...step.result, reboots,
          robots: step.result.robots.flatMap((state) => {
            const robot = robots.get(state.robotId)
            return robot ? [{ ...state, direction: robot.direction }] : []
          }),
        },
      }
    }
    const { action } = step.result
    const pushedRobots = this.players.flatMap(({ robot }) => {
      if (robot.id === action.robotId) return []
      const final = this.robotSnapshot(robot)
      const before = pending.before.get(robot.id)
      return before && samePosition(final.position, before.position) && final.direction === before.direction
        ? [] : [{ robotId: robot.id, ...final }]
    })
    return {
      type: 'robot',
      result: {
        ...step.result, pushedRobots, reboots, rebootsStaged: true,
        action: { ...action, direction: robots.get(action.robotId)?.direction ?? action.direction },
      },
    }
  }

  private applyGears(robots: readonly EnvironmentRobotState[]): void {
    for (const { robotId, direction } of robots) {
      const robot = this.roster.requireOwner(robotId).robot
      robot.turn(direction - robot.direction)
    }
  }

  private applyCheckpoints(progress: Extract<EnvironmentChanges, { kind: 'CHECKPOINTS' }>['checkpointProgress']): void {
    for (const { playerId, lastCheckpoint } of progress) {
      this.roster.requirePlayer(playerId).completeCheckpoint(lastCheckpoint)
      if (lastCheckpoint === this.board.checkpointCount) this.lifecycle.finish(playerId)
    }
  }

  private concludeRegister(): ActivationProgress {
    this.environment = null
    if (this.roster.players.length === 0) {
      this.finishRound()
      return { roundConcluded: true, declaredWinner: null }
    }
    this.finishRegister()
    const declaredWinner = this.winner
    if (declaredWinner !== undefined) {
      this.discardPrograms()
      return { roundConcluded: false, declaredWinner }
    }
    if (this.registerIndex === REGISTER_COUNT || !this.hasEligibleRobot()) {
      this.finishRound()
      return { roundConcluded: true, declaredWinner: null }
    }
    return NO_PROGRESS
  }

  private hasEligibleRobot(): boolean {
    return this.roster.players.some(({ robot }) => !this.cancelledRobotIds.has(robot.id))
  }

  // Gameplay movement resolves entry effects; Board movement only changes positions.
  private moveRobot(robot: Robot, direction: Direction, steps: PositiveInteger, movement: CardMovement): void {
    for (let step = 0; step < steps; step++) {
      const start = this.getRobotPosition(robot.id)
      const movedRobotIds = this.robotPlacements.push(robot.id, direction)
      if (movedRobotIds.length === 0) return
      const movedTo = this.getRobotPosition(robot.id)

      for (const id of movedRobotIds) {
        const movedRobot = this.roster.requireOwner(id).robot
        const position = this.getRobotPosition(id)
        const entry = this.resolveMovementEntry(movedRobot, position, neighbour(position, opposite(direction)), movement.reboots)
        if (entry === 'stop') {
          movement.beforeFall ??= id === robot.id ? start : movedTo
          if (id === robot.id) return
        }
      }
    }
  }

  private *resolveRobotAction(player: Player, movement: CardMovement): Resolution<NextActionResult> {
    const robot = player.robot
    const registerIndex = this.registerIndex
    const start = this.getRobotPosition(robot.id)
    const card = player.registers.cardAt(UnsignedInteger(registerIndex))
    const previousPositions = new Map(this.players.map(({ robot }) => [robot.id, this.getRobotPosition(robot.id)]))
    const resolvedInstruction = yield* this.resolveRegister(player, card, movement)
    const present = this.roster.getPlayer(player.id).isOk()
    if (present) this.activatedRobotIds.add(robot.id)
    const action: RobotActionResult = {
      robotId: robot.id,
      card,
      resolvedInstruction,
      position: present ? this.getRobotPosition(robot.id) : start,
      direction: robot.direction,
    }
    const pushedRobots = this.roster.players.flatMap(({ robot: other }) => {
      if (other.id === robot.id) return []
      const position = this.robotPlacements.positionOf(other.id)
      const previous = previousPositions.get(other.id)
      if (previous && samePosition(position, previous)) return []
      return [{ robotId: other.id, position, direction: other.direction }]
    })

    const progress = this.recheckActivationPhase()
    return { playerId: player.id, registerIndex, action, pushedRobots, reboots: movement.reboots, ...progress }
  }

  prepareNextDecisions(): DecisionGroup | null {
    if (this.resolution?.ready) return null
    if (this.requirePhase('activation').isErr() || this.pendingDecisions || this.pendingRebootAction) {
      return this.pendingDecisions
    }
    if (!this.resolution) {
      const player = this.hasPendingEnvironment ? undefined : this.nextPlayerByPriority()
      if (!this.hasPendingEnvironment && !player) return null
      this.resolution = { iterator: this.resolveStep(player), actorId: player?.id }
    }
    const resolution = this.resolution
    const next = resolution.iterator.next(resolution.choice?.answer ?? '')
    resolution.choice = undefined
    if (next.done) {
      resolution.ready = next.value
      return null
    }
    const { playerId, choice } = next.value
    const decision = { ...choice, id: randomUUID(), registerIndex: this.registerIndex }
    const group = { id: randomUUID(), playerId, decisions: [decision] } satisfies DecisionGroup
    resolution.choice = { group }
    return group
  }

  submitDecisions(playerId: PlayerId, payload: SubmitDecisions): Result<RebootResult | undefined, PhaseError | 'INVALID_DECISIONS'> {
    return this.requirePhase('activation').andThen(() => {
      const [submission] = payload.answers
      if (payload.answers.length !== 1) return err('INVALID_DECISIONS')
      const group = this.pendingDecisions
      if (!group || group.playerId !== playerId || group.id !== payload.groupId) return err('INVALID_DECISIONS')

      const [decision] = group.decisions
      if (submission.decisionId !== decision.id) return err('INVALID_DECISIONS')
      if (decision.kind === 'reboot') {
        const facing = decision.options.find((option) => option === submission.option)
        return facing === undefined ? err('INVALID_DECISIONS') : ok(this.finishReboot(playerId, Direction[facing]))
      }
      const answer = decision.options.find((option) => option === submission.option)
      if (answer === undefined) return err('INVALID_DECISIONS')

      this.resolution!.choice!.answer = answer
      return ok(undefined)
    })
  }

  private dealInitialHands(): void {
    for (const player of this.players) {
      if (player.hand.length === 0) player.drawHand()
      player.resetRegisters()
    }
  }

  private dealNewHands(): void {
    for (const player of this.players) {
      player.drawHand()
      player.resetRegisters()
    }
  }

  private startActivationPhase(): void {
    this.lifecycle.enterActivation()
    this.registerIndex = 0
    this.activatedRobotIds.clear()
    this.cancelledRobotIds.clear()
    this.resolution = null
  }

  private nextPlayerByPriority(): Player | undefined {
    let nextPlayer: Player | undefined
    let nearestDistance = Infinity
    let smallestOffset = Infinity
    const fullTurn = 2 * Math.PI
    const antenna = this.board.antenna
    const antennaAngle = antenna.angle % fullTurn

    // Radians start east and increase clockwise because board y increases south.
    // Recheck current positions every action; exact ties retain roster order.
    for (const player of this.players) {
      if (this.activatedRobotIds.has(player.robot.id) || this.cancelledRobotIds.has(player.robot.id)) continue
      const position = this.robotPlacements.positionOf(player.robot.id)
      const dx = position.x - antenna.x
      const dy = position.y - antenna.y
      const distance = Math.abs(dx) + Math.abs(dy)
      if (distance > nearestDistance) continue
      const angle = Math.atan2(dy, dx)
      const offset = ((angle - antennaAngle) % fullTurn + fullTurn) % fullTurn
      if (distance < nearestDistance || (distance === nearestDistance && offset < smallestOffset)) {
        nextPlayer = player
        nearestDistance = distance
        smallestOffset = offset
      }
    }
    return nextPlayer
  }

  private *resolveRegister(player: Player, card: Card, movement: CardMovement): Resolution<ResolvedInstruction | undefined> {
    let repeatedDamage = false
    let current: Card | undefined = card
    let damagePlayed = 0
    while (current && this.roster.getPlayer(player.id).isOk()) {
      if (this.registerIndex === 0 && current.instruction === 'AGAIN') {
        current = player.drawReplacement()
        continue
      }
      const instruction = this.instructionForRegister(player, current.instruction)
      if (!isDamageInstruction(instruction)) {
        if (repeatedDamage) player.rememberRepeatSource(this.registerIndex, instruction)
        return yield* this.executeCard(player, instruction, movement)
      }
      if (isDamageInstruction(current.instruction)) {
        if (damagePlayed++ === DAMAGE_CARD_COUNT) {
          // A depleted supply can keep recycling fallback damage during a draw.
          player.discard([current])
          break
        }
        if (current === card) player.spendDamage(card)
        const type = current.instruction
        if (type === 'WORM') {
          const position = this.getRobotPosition(player.robot.id)
          movement.beforeFall = position
          movement.reboots.push(this.rebootRobot(player.robot, position, position, 'WORM'))
          return undefined
        }
        yield* this.applyDamageCard(player, type)
        this.damageSupply.replenish(type)
      } else if (current === card) {
        repeatedDamage = true
      }
      if (this.roster.getPlayer(player.id).isErr()) break
      current = player.drawReplacement()
    }
    if (repeatedDamage) player.rememberRepeatSource(this.registerIndex, undefined)
    return undefined
  }

  private *awardDamage(player: Player, preferred: DamageInstruction, count: number): Resolution<void> {
    for (let i = 0; i < count && this.roster.getPlayer(player.id).isOk(); i++) {
      let card = this.damageSupply.draw(preferred)
      if (!card) {
        const options = this.damageSupply.available
        if (options.length === 0) break
        const answer = options.length === 1 ? options[0] : yield {
          playerId: player.id, choice: { kind: 'damage', instruction: preferred, options },
        }
        if (this.roster.getPlayer(player.id).isErr()) break
        const selected = options.find((option) => option === answer)
        if (selected) card = this.damageSupply.draw(selected)
      }
      if (card) player.discard([card])
    }
  }

  private *applyDamageCard(player: Player, instruction: Exclude<DamageInstruction, 'WORM'>): Resolution<void> {
    if (instruction === 'TROJAN_HORSE') yield* this.awardDamage(player, 'SPAM', 2)
    if (instruction !== 'VIRUS') return
    const origin = this.getRobotPosition(player.robot.id)
    for (const other of this.players) {
      if (other === player || this.roster.getPlayer(other.id).isErr()) continue
      const target = this.getRobotPosition(other.robot.id)
      if (Math.abs(origin.x - target.x) + Math.abs(origin.y - target.y) <= 6) {
        yield* this.awardDamage(other, 'VIRUS', 1)
      }
    }
  }

  private instructionForRegister(player: Player, instruction: Instruction | undefined): RegisterInstruction | undefined {
    let index = this.registerIndex
    // Again and Repeat Routine follow the previous register so interactive cards ask again.
    while (instruction === 'AGAIN' || instruction === 'REPEAT_ROUTINE') {
      if (index === 0) return undefined
      instruction = player.instructionToRepeat(UnsignedInteger(--index))
    }
    return instruction
  }

  private *executeCard(player: Player, instruction: ActivationInstruction | undefined, movement: CardMovement): Resolution<ResolvedInstruction | undefined> {
    const robot = player.robot
    let resolved: ResolvedInstruction | undefined
    switch (instruction) {
      case 'SPEED_ROUTINE':
        resolved = 'MOVE_3'
        break
      case 'SANDBOX_ROUTINE':
      case 'WEASEL_ROUTINE': {
        const options: ResolvedInstruction[] = instruction === 'SANDBOX_ROUTINE'
          ? Object.keys(effects) as ResolvedInstruction[] : ['TURN_LEFT', 'TURN_RIGHT', 'U_TURN']
        const answer = yield {
          playerId: player.id, choice: { kind: 'card', instruction, options },
        }
        resolved = options.find((option) => option === answer)
        break
      }
      default:
        resolved = instruction
    }
    if (resolved === undefined || this.roster.getPlayer(player.id).isErr()) return undefined
    const effect = effects[resolved]
    if (effect.kind === 'move') {
      const direction = effect.steps < 0 ? opposite(robot.direction) : robot.direction
      this.moveRobot(robot, direction, PositiveInteger(Math.abs(effect.steps)), movement)
    } else {
      robot.turn(effect.quarterTurns)
    }
    return resolved
  }

  private resolveMovementEntry(robot: Robot, position: Position, from: Position, reboots: RebootResult[]): 'continue' | 'stop' {
    const tile = this.board.getTile(position)
    const effect = tile === undefined ? 'reboot' : tile.entryEffect
    switch (effect) {
      case undefined:
        return 'continue'
      case 'reboot':
        reboots.push(this.rebootRobot(robot, position, from))
        return 'stop'
      default: {
        const unexpectedEffect: never = effect
        throw new Error(`Unsupported tile entry effect: ${String(unexpectedEffect)}`)
      }
    }
  }

  // Reboots on the free reboot tile closest to where the robot fell; ties keep board order.
  private rebootRobot(robot: Robot, fellAt: Position, from: Position, cause?: 'WORM'): RebootResult {
    const distance = (tile: Position) => Math.abs(tile.x - fellAt.x) + Math.abs(tile.y - fellAt.y)
    const start = this.startPositions.get(robot.id)
    const rebootBoardPosition = this.board.getTile(fellAt) ? fellAt : from
    const closestFirst = start && this.board.isOnStartingBoard(rebootBoardPosition) ? [start]
      : [...this.board.rebootTiles].sort((a, b) => distance(a) - distance(b))
    let destination: Position | undefined
    let clearance: RebootResult['clearance']
    for (const position of closestFirst) {
      const blockerId = this.robotPlacements.occupantAt(position)
      if (blockerId === undefined || blockerId === robot.id) {
        destination = position
        break
      }
      const tile = this.board.getTile(position)
      if (!(tile instanceof RebootTile)) continue
      const to = neighbour(position, tile.clearanceDirection)
      if (this.board.blocksMovementFrom(position, tile.clearanceDirection) ||
          !this.board.allowsPlacement(to) || this.robotPlacements.occupantAt(to) !== undefined) continue
      const blocker = this.roster.requireOwner(blockerId).robot
      clearance = { robotId: blockerId, from: position, to, direction: blocker.direction }
      destination = position
      break
    }
    destination ??= this.robotPlacements.nearestFreePosition(closestFirst[0])
    if (destination === undefined) throw new Error('No safe reboot destination is available')
    if (clearance) this.robotPlacements.relocate(clearance.robotId, clearance.to)
    this.robotPlacements.relocate(robot.id, destination)
    this.cancelledRobotIds.add(robot.id)
    const player = this.roster.requireOwner(robot.id)
    player.discardProgram()
    player.resetRegisters()
    return {
      robotId: robot.id, fellAt: { ...fellAt }, landedAt: { ...destination },
      ...(clearance ? { clearance } : {}),
      ...(cause ? { cause } : {}),
    }
  }

  private finishRegister(): void {
    this.activatedRobotIds.clear()
    this.registerIndex++
  }

  private discardPrograms(): void {
    for (const player of this.players) {
      if (!this.cancelledRobotIds.has(player.robot.id)) player.discardProgram()
    }
    this.submittedPlayerIds.clear()
  }

  private finishRound(): void {
    this.discardPrograms()
    this.registerIndex = 0
    this.dealNewHands()
    this.#completedRounds++
    this.lifecycle.enterProgramming()
  }
}
