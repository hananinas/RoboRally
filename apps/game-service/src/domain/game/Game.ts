import { randomUUID } from 'node:crypto'
import { err, ok, type Result } from 'neverthrow'
import type { Board } from '@/domain/game/board/Board'
import { effects, isDamageInstruction, ORIENTATIONS, type DamageDecision, type DamageInstruction, type CardDecision, type DecisionGroup, type RebootDecision, type Instruction, type ResolvedInstruction, type SubmitDecisions } from '@robo-rally/game-events'
import {
  NO_PROGRESS,
  mergeProgress,
  type ActivationStep,
  type AppliedEnvironmentChanges,
  type BoardMovement,
  type CardMovement,
  type CheckpointChanges,
  type EnergyChanges,
  type EnergyCollection,
  type EnvironmentProgress,
  type GameProgress,
  type LaserChanges,
  type NextActionResult,
  type PendingRebootAction,
  type RebootResult,
  type ResolvedActivationStep,
  type RobotActionResult,
  type StagedReboot,
  type StartedAction,
} from '@/domain/game/activation'
import { captureEnvironmentSnapshot, environmentStepsFor, type EnvironmentRobotState } from '@/domain/game/environment'
import { Card } from '@/domain/game/Card'
import { DAMAGE_CARD_COUNT, DamageSupply } from '@/domain/game/DamageSupply'
import type { GameSnapshot } from '@/domain/game/GameSnapshot'
import { UPGRADE_CATALOG, type UpgradeCard } from '@/domain/game/UpgradeCard'
import { UpgradeShop } from '@/domain/game/UpgradeShop'
import type { CardId, GameId, PlayerId, RobotId, UpgradeCardId } from '@/domain/game/ids'
import { Player, type AddUpgradeError } from '@/domain/game/Player'
import { REGISTER_COUNT, type RegisterView } from '@/domain/game/Registers'
import { Robot } from '@/domain/game/Robot'
import { RobotPlacements } from '@/domain/game/RobotPlacements'
import { Roster } from '@/domain/game/Roster'
import { Direction, manhattanDistance, neighbour, opposite, orientationOf, samePosition, type Position } from '@/domain/game/spatial'
import { RebootTile } from '@/domain/game/board/Tile'
import { Integer, PositiveInteger, UnsignedInteger } from '@/numbers'
import {
  GameLifecycle,
  GAME_PHASES,
  type AbortError,
  type ActiveError,
  type GamePhase,
  type PauseError,
  type PhaseError,
  type ResumeError,
} from '@/domain/game/GameLifecycle'

export { GAME_PHASES }
export type { GamePhase, PauseError, ResumeError, AbortError, ActiveError, PhaseError }

function energyKey({ x, y }: Readonly<{ x: number; y: number }>): string {
  return `${x},${y}`
}

// The energy tiles that still hold a cube, checked against the board's energy tiles.
function restoreEnergyCubes(board: Board, positions: readonly Readonly<{ x: number; y: number }>[]): Set<string> {
  const tiles = new Set(board.energyTiles.map(energyKey))
  const cubes = positions.map(energyKey)
  if (!cubes.every((key) => tiles.has(key))) {
    throw new RangeError('Every energy cube must sit on an energy tile')
  }
  return new Set(cubes)
}

export type SubmitProgramError =
  | PhaseError
  | 'PLAYER_NOT_IN_GAME'
  | 'ALREADY_SUBMITTED'
  | 'INVALID_PROGRAM'

export type UpdateRegistersError = SubmitProgramError

export type UpgradeDoneError = PhaseError | 'PLAYER_NOT_IN_GAME' | 'ALREADY_DONE'

export type UseUpgradeError = PhaseError | 'PLAYER_NOT_IN_GAME' | 'UPGRADE_NOT_OWNED' | 'ROBOT_REBOOTED'

export type UpgradeTurnError = PhaseError | 'PLAYER_NOT_IN_GAME' | 'NOT_YOUR_TURN'
export type BuyUpgradeError = UpgradeTurnError | 'CARD_NOT_IN_SHOP' | 'NOT_ENOUGH_ENERGY' | AddUpgradeError

// The cards for sale and whose turn it is to buy; buyerId is null once every player has had a turn.
export type UpgradeShopState = Readonly<{ cards: readonly UpgradeCard[]; buyerId: PlayerId | null }>

// A purchase, with the buyer's energy after paying.
export type BoughtUpgrade = Readonly<{ playerId: PlayerId; card: UpgradeCard; energy: number }>

// A temporary upgrade that was used and discarded, with the player's energy afterwards.
export type UsedUpgrade = Readonly<{ playerId: PlayerId; card: UpgradeCard; energy: number }>

export type CompletedProgram = Readonly<{
  playerId: PlayerId
  cards: readonly Card[]
}>


export type PlayerPlacement = Readonly<{
  player: Player
  position: Position
}>

export type RestoreOptions = Readonly<{
  id: GameId
  name: string
  board: Board
  snapshot: GameSnapshot
}>

type GameOptions = Readonly<{
  id: GameId
  board: Board
  players: readonly PlayerPlacement[]
  name: string
  upgradeShop: UpgradeShop
  energyCubes: Set<string>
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
  private readonly environmentSteps: ReturnType<typeof environmentStepsFor>
  private readonly lifecycle = new GameLifecycle(GAME_PHASES.PROGRAMMING)
  private registerIndex = 0
  #completedRounds = 0
  private resolution: ResolvingStep | null = null
  private readonly damageSupply = new DamageSupply()
  private environment: EnvironmentProgress | null = null
  private pendingRebootAction: PendingRebootAction | null = null
  private readonly submittedPlayerIds = new Set<PlayerId>()
  private readonly upgradeDonePlayerIds = new Set<PlayerId>()
  private readonly activatedRobotIds = new Set<RobotId>()
  private readonly cancelledRobotIds = new Set<RobotId>()
  // Energy tiles that still hold their cube, as "x,y". Kept here rather than on the
  // tiles, since every game on a map shares its Board.
  readonly #energyCubes: Set<string>
  // The upgrade deck, its discard pile and the cards for sale.
  readonly #upgradeShop: UpgradeShop
  // While the shop is open: the players still to buy or pass, in priority order.
  #upgradeBuyers: PlayerId[] | null = null

  private constructor({
    id,
    board,
    players,
    name,
    upgradeShop,
    energyCubes,
  }: GameOptions) {
    this.id = id
    this.board = board
    this.environmentSteps = environmentStepsFor(board)
    this.robotPlacements = new RobotPlacements(board)
    this.name = name
    this.roster = new Roster(players.map(({ player }) => player))
    this.#energyCubes = energyCubes
    this.#upgradeShop = upgradeShop
    for (const { player, position } of players) this.robotPlacements.place(player.robot.id, position)
  }

  static fromSnapshot({ id, name, board, snapshot }: RestoreOptions): Game {
    for (const { hand, deck } of snapshot.players) {
      if (hand.length + deck.drawPile.length + deck.discardPile.length < REGISTER_COUNT) {
        throw new RangeError(`Every player must hold at least ${REGISTER_COUNT} cards`)
      }
    }
    const game = new Game({
      id,
      name,
      board,
      players: snapshot.players.map((state) => ({
        player: Player.restore(state),
        position: { x: Integer(state.position.x), y: Integer(state.position.y) },
      })),
      energyCubes: restoreEnergyCubes(board, snapshot.energyCubes),
      upgradeShop: UpgradeShop.fromSnapshot(snapshot.upgradeShop),
    })
    if (snapshot.damageSupply) {
      game.damageSupply.restore(snapshot.damageSupply)
    } else {
      for (const player of game.players) {
        for (const instruction of player.heldDamage) game.damageSupply.draw(instruction)
      }
    }
    game.#completedRounds = snapshot.completedRounds
    return game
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
    const midRound = this.roster.players.some((player) => player.registers.slots.some((card) => card !== null))
    if (midRound && this.winner === undefined && !this.aborted) {
      throw new Error('Cannot snapshot a game that could still resume while cards sit in registers')
    }
    return {
      completedRounds: this.#completedRounds,
      damageSupply: this.damageSupply.snapshot,
      players: this.roster.players.map((player) =>
        player.snapshot(this.robotPlacements.positionOf(player.robot.id))),
      energyCubes: this.board.energyTiles.filter((position) => this.hasEnergyCube(position))
        .map(({ x, y }) => ({ x, y })),
      upgradeShop: this.#upgradeShop.snapshot,
    }
  }

  // The open shop, or null while it is closed.
  get upgradeShopState(): UpgradeShopState | null {
    if (!this.#upgradeBuyers) return null
    return { cards: this.#upgradeShop.cards, buyerId: this.#upgradeBuyers[0] ?? null }
  }

  // Start of the upgrade phase (2016 Game Guide, p. 5): refills the shop to one card per player,
  // and lines the players up to buy in priority order.
  private openUpgradeShop(): void {
    this.#upgradeShop.refill(this.players.length)
    this.#upgradeBuyers = this.playersByPriority().map(({ id }) => id)
  }

  // Buys one card for the player whose turn it is; buying ends the turn.
  buyUpgrade(playerId: PlayerId, cardId: UpgradeCardId): Result<BoughtUpgrade, BuyUpgradeError> {
    return this.requireUpgradeTurn(playerId).andThen((player): Result<BoughtUpgrade, BuyUpgradeError> => {
      const card = this.#upgradeShop.cards.find(({ id }) => id === cardId)
      if (!card) return err('CARD_NOT_IN_SHOP')
      const fits = player.canAddUpgrade(card)
      if (fits.isErr()) return err(fits.error)
      const paid = player.spendEnergy(card.cost)
      if (paid.isErr()) return err(paid.error)
      this.#upgradeShop.take(card.id)
      player.addUpgrade(card)._unsafeUnwrap()
      this.#upgradeBuyers!.shift()
      return ok({ playerId: player.id, card, energy: player.energy })
    })
  }

  // The shop is open for exactly as long as the upgrade phase lasts. A player who does not
  // want to buy ends their turn by finishing the upgrade phase; see markUpgradeDone.
  private requireUpgradeTurn(playerId: PlayerId): Result<Player, UpgradeTurnError> {
    return this.requireActive()
      .andThen(() => this.requirePhase(GAME_PHASES.UPGRADE))
      .andThen(() => this.roster.getPlayer(playerId))
      .andThen((player) => this.#upgradeBuyers?.[0] === player.id ? ok(player) : err('NOT_YOUR_TURN' as const))
  }

  // Uses one of the player's temporary upgrades during the programming or activation phase
  // (2016 Game Guide, p. 5); the card then goes to the upgrade discard pile. A robot that
  // rebooted this round may not use upgrades (p. 15).
  useUpgrade(playerId: PlayerId, cardId: UpgradeCardId): Result<UsedUpgrade, UseUpgradeError> {
    const phase = this.requireActive().andThen(() => this.requirePhase(GAME_PHASES.PROGRAMMING)
      .orElse(() => this.requirePhase(GAME_PHASES.ACTIVATION)))
    return phase
      .andThen(() => this.roster.getPlayer(playerId))
      .andThen((player) => {
        const card = player.upgrades.find((owned) => owned.id === cardId && owned.kind === 'TEMPORARY')
        if (!card) return err('UPGRADE_NOT_OWNED' as const)
        if (this.requirePhase(GAME_PHASES.ACTIVATION).isOk() && this.cancelledRobotIds.has(player.robot.id)) {
          return err('ROBOT_REBOOTED' as const)
        }
        this.applyTemporaryUpgrade(player, card)
        player.removeUpgrade(card.id)
        this.#upgradeShop.discard(card)
        return ok({ playerId: player.id, card, energy: player.energy })
      })
  }

  private applyTemporaryUpgrade(player: Player, card: UpgradeCard): void {
    switch (card.upgrade) {
      case 'RECHARGE':
        player.gainEnergy(UPGRADE_CATALOG.RECHARGE.energy)
        return
      case 'HOVER_UNIT':
        throw new Error('Hover Unit is a permanent upgrade')
      default: {
        const unexpected: never = card.upgrade
        throw new Error(`Unsupported upgrade: ${String(unexpected)}`)
      }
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

  requireActive(): Result<void, ActiveError> {
    return this.lifecycle.requireActive()
  }

  requirePhase(phase: GamePhase): Result<void, 'WRONG_PHASE'> {
    return this.lifecycle.requirePhase(phase)
  }

  get paused(): boolean {
    return this.lifecycle.isPaused
  }

  get aborted(): boolean {
    return this.lifecycle.isAborted
  }

  get abandoned(): boolean {
    return this.lifecycle.isAbandoned
  }

  get winner(): PlayerId | undefined {
    return this.lifecycle.winnerId
  }

  pause(): Result<void, PauseError> {
    return this.lifecycle.pause()
  }

  resume(): Result<GameProgress, ResumeError> {
    return this.lifecycle.resume().map(() => {
      this.recheckProgrammingPhase()
      const upgrade = this.recheckUpgradePhase()
      return mergeProgress(upgrade, this.resolution ? NO_PROGRESS : this.recheckActivationPhase())
    })
  }

  abort(): Result<void, AbortError> {
    return this.lifecycle.abort().map(() => {
      this.resolution = null
      this.pendingRebootAction = null
      this.upgradeDonePlayerIds.clear()
      this.#upgradeBuyers = null
    })
  }

  hasSubmittedProgram(playerId: PlayerId): boolean {
    return this.submittedPlayerIds.has(playerId)
  }

  hasMarkedUpgradeDone(playerId: PlayerId): boolean {
    return this.upgradeDonePlayerIds.has(playerId)
  }

  hasEnergyCube(position: Position): boolean {
    return this.#energyCubes.has(energyKey(position))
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

  registerViewsFor(playerId: PlayerId): readonly RegisterView[] {
    const player = this.roster.requirePlayer(playerId)
    return player.registers.publicView(
      this.registerIndex,
      this.activatedRobotIds.has(player.robot.id) || this.resolution?.actorId === player.id,
    )
  }

  removePlayer(playerId: PlayerId): GameProgress {
    const removed = this.roster.remove(playerId)
    if (removed.isErr()) return NO_PROGRESS
    const player = removed.value
    this.robotPlacements.remove(player.robot.id)
    this.submittedPlayerIds.delete(playerId)
    this.upgradeDonePlayerIds.delete(playerId)
    this.activatedRobotIds.delete(player.robot.id)
    this.cancelledRobotIds.delete(player.robot.id)
    if (this.#upgradeBuyers) this.#upgradeBuyers = this.#upgradeBuyers.filter((id) => id !== playerId)
    const choice = this.resolution?.choice
    if (choice?.group.playerId === playerId && choice.answer === undefined) choice.answer = ''
    for (const instruction of player.heldDamage) this.damageSupply.replenish(instruction)
    if (this.roster.players.length === 0) {
      this.resolution = null
      this.pendingRebootAction = null
      this.lifecycle.abandon()
      return NO_PROGRESS
    }
    if (this.pendingRebootAction) {
      this.pendingRebootAction.reboots = this.pendingRebootAction.reboots.filter(
        ({ group, result }) => group.playerId !== playerId || result.direction !== undefined,
      )
    }
    const progress = this.resolution ? NO_PROGRESS : this.recheckActivationPhase()
    this.recheckProgrammingPhase()
    return mergeProgress(progress, this.recheckUpgradePhase())
  }

  private checkCanSubmitProgram(
    playerId: PlayerId,
  ): Result<Player, Exclude<SubmitProgramError, 'INVALID_PROGRAM'>> {
    return this.requireActive()
      .andThen(() => this.requirePhase(GAME_PHASES.PROGRAMMING))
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
    const active = this.requireActive()
    if (active.isErr() && active.error !== 'GAME_PAUSED') return err(active.error)
    const phase = this.requirePhase(GAME_PHASES.PROGRAMMING)
    if (phase.isErr()) return err(phase.error)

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
      this.requireActive().isOk() &&
      this.requirePhase(GAME_PHASES.PROGRAMMING).isOk() &&
      this.players.length > 0 &&
      this.players.every((player) => this.submittedPlayerIds.has(player.id))
    ) {
      this.startActivationPhase()
    }
  }

  markUpgradeDone(playerId: PlayerId): Result<GameProgress, UpgradeDoneError> {
    return this.requireActive()
      .andThen(() => this.requirePhase(GAME_PHASES.UPGRADE))
      .andThen(() => this.roster.getPlayer(playerId))
      .andThen((player) => this.upgradeDonePlayerIds.has(player.id) ? err('ALREADY_DONE' as const) : ok(player))
      .map((player) => {
        this.upgradeDonePlayerIds.add(player.id)
        // Done also ends the player's turn in the shop, so the queue never waits on them.
        this.#upgradeBuyers = this.#upgradeBuyers?.filter((id) => id !== player.id) ?? null
        return this.recheckUpgradePhase()
      })
  }

  // An empty roster leaves the phase too: nobody is left to press Done.
  private recheckUpgradePhase(): GameProgress {
    if (
      this.requireActive().isOk() &&
      this.requirePhase(GAME_PHASES.UPGRADE).isOk() &&
      this.players.every((player) => this.upgradeDonePlayerIds.has(player.id))
    ) {
      return this.startProgrammingPhase()
    }
    return NO_PROGRESS
  }

  private startProgrammingPhase(): GameProgress {
    this.lifecycle.enterPhase(GAME_PHASES.PROGRAMMING)
    this.dealNewHands()
    this.upgradeDonePlayerIds.clear()
    this.#upgradeBuyers = null
    return { ...NO_PROGRESS, programmingStarted: true }
  }

  get hasPendingEnvironment(): boolean {
    return this.environment !== null
  }

  private recheckActivationPhase(): GameProgress {
    if (this.requireActive().isErr() || this.requirePhase(GAME_PHASES.ACTIVATION).isErr()) {
      return NO_PROGRESS
    }
    if (!this.hasPendingEnvironment && this.roster.players.every(({ robot }) =>
      this.activatedRobotIds.has(robot.id) || this.cancelledRobotIds.has(robot.id))) {
      this.environment = { stepIndex: 0 }
    }
    return NO_PROGRESS
  }

  executeNextStep(): ActivationStep {
    if (!this.resolution?.ready) {
      if (this.requireActive().isErr() || this.requirePhase(GAME_PHASES.ACTIVATION).isErr()) {
        throw new Error('Game is not executing')
      }
      if (!this.resolution && this.pendingRebootAction) return this.continueRebootAction(this.pendingRebootAction)
      const group = this.prepareNextDecisions()
      if (group?.decisions[0].kind === 'card') throw new Error('An interactive card requires a choice before execution')
      if (group) throw new Error('A damage card requires a choice before execution')
    }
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

    const steps = this.environmentSteps
    const snapshot = captureEnvironmentSnapshot(this.board, this.robotPlacements, this.roster.players, this.cancelledRobotIds)
    const changes = steps[environment.stepIndex](snapshot, this.board, environment.rebooted, this.registerIndex)
    let movement: BoardMovement | undefined
    let applied: AppliedEnvironmentChanges
    switch (changes.kind) {
      case 'CONVEYORS':
      case 'PUSH_PANELS':
        movement = changes
        applied = this.applyBoardMovement(changes, environment)
        break
      case 'GEARS':
        this.applyGears(changes.robots)
        applied = changes
        break
      case 'LASERS':
      case 'ROBOT_LASERS':
        yield* this.awardLaserDamage(changes.beams)
        applied = changes
        break
      case 'ENERGY':
        applied = { kind: changes.kind, energyCollected: this.applyEnergy(changes.robotsOnEnergyTiles) }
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
      { type: 'environment', result: { ...applied, ...progress } }, before, movement,
    )
  }

  private applyBoardMovement(changes: BoardMovement, environment: EnvironmentProgress) {
    const reboots: RebootResult[] = []
    this.robotPlacements.moveSimultaneously(changes.robots)
    // Assign reboot destinations in fall-square reading order.
    const arrivals = [...changes.robots].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
    for (const { robotId, position, direction } of arrivals) {
      const robot = this.roster.requireOwner(robotId).robot
      robot.turn(direction - robot.direction)
      this.resolveMovementEntry(robot, position, reboots)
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
    return { ...changes, robots, reboots }
  }

  private *prepareReboots(
    step: ResolvedActivationStep, before: PendingRebootAction['before'], movement?: Position | BoardMovement,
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
    step: ResolvedActivationStep, before: PendingRebootAction['before'], movement?: Position | BoardMovement,
  ): ActivationStep {
    const reboots = 'reboots' in step.result
      ? step.result.reboots.filter(({ robotId }) => this.roster.getOwner(robotId).isOk()) : []
    if (!reboots.length) return step
    const first = reboots[0]
    const facing = before.get(first.robotId)?.direction
    // Board movement arrivals are the positions before reboot placement and pad clearance.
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
          orientation: orientationOf(robot.direction), options: [...ORIENTATIONS],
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
      if (!('reboots' in step.result)) return step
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

  // 2016 Game Guide, pages 8 and 13: a robot ending a register on an energy tile
  // takes its cube, and the tile stays empty for the rest of the game. Ending
  // the fifth register on an empty energy tile takes a cube from the bank
  // instead, which never runs out. One cube per robot per register.
  private applyEnergy(robots: EnergyChanges['robotsOnEnergyTiles']): EnergyCollection[] {
    const finalRegister = this.registerIndex === REGISTER_COUNT - 1
    return robots.flatMap(({ playerId, position }) => {
      const source = this.#energyCubes.delete(energyKey(position)) ? 'TILE'
        : finalRegister ? 'BANK' : undefined
      if (source === undefined) return []
      const player = this.roster.requirePlayer(playerId)
      player.gainEnergy()
      return [{ playerId, position, source, energy: player.energy }]
    })
  }

  private applyCheckpoints(progress: CheckpointChanges['checkpointProgress']): void {
    for (const { playerId, lastCheckpoint } of progress) {
      this.roster.requirePlayer(playerId).completeCheckpoint(lastCheckpoint)
      if (lastCheckpoint === this.board.checkpointCount) this.lifecycle.finish(playerId)
    }
  }

  private concludeRegister(): GameProgress {
    this.environment = null
    this.finishRegister()
    const declaredWinner = this.winner
    if (declaredWinner !== undefined) {
      this.discardPrograms()
      return { ...NO_PROGRESS, declaredWinner }
    }
    if (this.registerIndex === REGISTER_COUNT || !this.hasEligibleRobot()) {
      return mergeProgress(this.finishRound(), { ...NO_PROGRESS, roundConcluded: true })
    }
    return NO_PROGRESS
  }

  private hasEligibleRobot(): boolean {
    return this.roster.players.some(({ robot }) => !this.cancelledRobotIds.has(robot.id))
  }

  // Gameplay movement resolves entry effects; Board movement only changes positions.
  private moveRobot(robot: Robot, direction: Direction, steps: PositiveInteger, movement: CardMovement): void {
    // Hover Unit (2016 Game Guide, p. 27): the moving robot passes over pits, but falls in if it
    // ends its move on one. Robots it pushes still fall, as do robots moved by board elements.
    const hovers = this.roster.requireOwner(robot.id).hasUpgrade('HOVER_UNIT')
    let hoveringFrom: Position | undefined
    for (let step = 0; step < steps; step++) {
      const start = this.getRobotPosition(robot.id)
      const movedRobotIds = this.robotPlacements.push(robot.id, direction)
      if (movedRobotIds.length === 0) break
      const movedTo = this.getRobotPosition(robot.id)

      for (const id of movedRobotIds) {
        if (id === robot.id) {
          if (hovers && step < steps - 1 && this.board.getTile(movedTo)?.kind === 'PIT') {
            hoveringFrom = start
            continue
          }
          hoveringFrom = undefined
        }
        const movedRobot = this.roster.requireOwner(id).robot
        const position = this.getRobotPosition(id)
        const entry = this.resolveMovementEntry(movedRobot, position, movement.reboots)
        if (entry === 'stop') {
          movement.beforeFall ??= id === robot.id ? start : movedTo
          if (id === robot.id) return
        }
      }
    }
    // A wall or a blocked push ended the move while the robot hovered above a pit.
    if (hoveringFrom !== undefined) {
      movement.beforeFall ??= hoveringFrom
      this.resolveMovementEntry(robot, this.getRobotPosition(robot.id), movement.reboots)
    }
  }

  private *resolveRobotAction(player: Player, movement: CardMovement): Resolution<NextActionResult> {
    const robot = player.robot
    const registerIndex = this.registerIndex
    const start = this.getRobotPosition(robot.id)
    const card = player.registers.cardAt(UnsignedInteger(registerIndex))
    const previousPositions = new Map(this.players.map(({ robot }) => [robot.id, this.getRobotPosition(robot.id)]))
    const previousEnergy = player.energy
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
    return {
      playerId: player.id, registerIndex, action, pushedRobots, reboots: movement.reboots,
      ...(player.energy === previousEnergy ? {} : { energy: player.energy }),
      ...progress,
    }
  }

  prepareNextDecisions(): DecisionGroup | null {
    if (this.requireActive().isErr() || this.requirePhase(GAME_PHASES.ACTIVATION).isErr()) return null
    if (this.resolution?.ready) return null
    if (this.pendingDecisions || this.pendingRebootAction) {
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
    return this.requireActive().andThen(() => this.requirePhase(GAME_PHASES.ACTIVATION)).andThen(() => {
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

  private dealNewHands(): void {
    for (const player of this.players) {
      player.drawHand()
      player.resetRegisters()
    }
  }

  private startActivationPhase(): void {
    this.lifecycle.enterPhase(GAME_PHASES.ACTIVATION)
    this.registerIndex = 0
    this.activatedRobotIds.clear()
    this.cancelledRobotIds.clear()
    this.resolution = null
  }

  // Recheck current positions every action.
  private nextPlayerByPriority(): Player | undefined {
    return this.playersByPriority().find((player) =>
      !this.activatedRobotIds.has(player.robot.id) && !this.cancelledRobotIds.has(player.robot.id))
  }

  // Players in priority order from the robots' current positions (2016 Game Guide, p. 4):
  // closest to the antenna first, ties clockwise from the antenna's dish, exact ties in roster order.
  private playersByPriority(): Player[] {
    const fullTurn = 2 * Math.PI
    const antenna = this.board.antenna
    const antennaAngle = antenna.angle % fullTurn
    // Radians start east and increase clockwise because board y increases south.
    const keyed = this.players.map((player) => {
      const position = this.robotPlacements.positionOf(player.robot.id)
      const dx = position.x - antenna.x
      const dy = position.y - antenna.y
      const offset = ((Math.atan2(dy, dx) - antennaAngle) % fullTurn + fullTurn) % fullTurn
      return { player, distance: manhattanDistance(position, antenna), offset }
    })
    // Array.prototype.sort is stable, so exact ties keep roster order.
    return keyed.sort((a, b) => a.distance - b.distance || a.offset - b.offset).map(({ player }) => player)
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
          movement.reboots.push(this.rebootRobot(player.robot, position, 'WORM'))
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

  private *awardLaserDamage(beams: LaserChanges['beams']): Resolution<void> {
    for (const { robotId, strength } of beams) {
      if (robotId === undefined) continue
      const target = this.roster.getOwner(robotId)
      if (target.isOk()) yield* this.awardDamage(target.value, 'SPAM', strength)
    }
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
      if (manhattanDistance(origin, target) <= 6) {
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
        const options: CardDecision['options'] = instruction === 'SANDBOX_ROUTINE'
          ? Object.keys(effects) as CardDecision['options'] : ['TURN_LEFT', 'TURN_RIGHT', 'U_TURN']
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
    if (resolved === 'POWER_UP') {
      this.roster.requireOwner(robot.id).gainEnergy()
      return resolved
    }
    const effect = effects[resolved]
    if (effect.kind === 'move') {
      const direction = effect.steps < 0 ? opposite(robot.direction) : robot.direction
      this.moveRobot(robot, direction, PositiveInteger(Math.abs(effect.steps)), movement)
    } else {
      robot.turn(effect.quarterTurns)
    }
    return resolved
  }

  private resolveMovementEntry(robot: Robot, position: Position, reboots: RebootResult[]): 'continue' | 'stop' {
    const tile = this.board.getTile(position)
    const effect = tile === undefined ? 'reboot' : tile.entryEffect
    switch (effect) {
      case undefined:
        return 'continue'
      case 'reboot':
        reboots.push(this.rebootRobot(robot, position))
        return 'stop'
      default: {
        const unexpectedEffect: never = effect
        throw new Error(`Unsupported tile entry effect: ${String(unexpectedEffect)}`)
      }
    }
  }

  // Reboots on the free reboot tile closest to where the robot fell; ties keep board order.
  private rebootRobot(robot: Robot, fellAt: Position, cause?: 'WORM'): RebootResult {
    const distance = (tile: Position) => manhattanDistance(tile, fellAt)
    const closestFirst = [...this.board.rebootTiles].sort((a, b) => distance(a) - distance(b))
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

  private finishRound(): GameProgress {
    this.discardPrograms()
    // Played cards are already discarded; the slots stay empty until the next programming phase.
    for (const player of this.players) player.resetRegisters()
    this.registerIndex = 0
    this.#completedRounds++
    this.upgradeDonePlayerIds.clear()
    this.lifecycle.enterPhase(GAME_PHASES.UPGRADE)
    this.openUpgradeShop()
    return this.recheckUpgradePhase()
  }
}
