import type {
  Card as CardPayload,
  CardsDealt,
  EnvironmentStepResolved,
  GameInitialization,
  ProgramFinalized,
  ProgrammingTimer,
  ProgramTimerChanged,
  GamePhase as GamePhasePayload,
  Position as PositionPayload,
  PrivateProgram,
  PublicGameState,
  RobotDesignId,
  VoteProposal,
  PublicRegisters,
  PublicRegisterSlot,
  RegistersChanged,
  User,
  Winner,
  RobotActionResolved,
  RebootEffect,
  PlayerState,
  Tile as TilePayload,
  UpgradeBought,
  UpgradeCard as UpgradeCardPayload,
  UpgradeShop as UpgradeShopPayload,
  UpgradeShopChanged,
  UpgradeUsed,
} from '@robo-rally/game-events'
import {
  ConveyorTile,
  EnergyTile,
  GearTile,
  LaserTile,
  PushPanelTile,
  orientationOf,
  RebootTile,
  type Card,
  type CompletedProgram,
  type Direction,
  type EnvironmentRobotState,
  type EnvironmentStepResult,
  type Game,
  type GameId,
  type GamePhase,
  type NextActionResult,
  type Player,
  type Position,
  type PlayerId,
  type RebootResult,
  type RegisterView,
  type Registers,
  type BoughtUpgrade,
  type UpgradeCard,
  type UpgradeShopState,
  type UsedUpgrade,
} from '@/domain/game/index'
import { Integer } from '@/numbers'
import type { GameSession } from '@/application/game/GameSession'

const phases: Record<GamePhase, GamePhasePayload> = {
  programming: 'PROGRAMMING',
  activation: 'EXECUTING',
  upgrade: 'UPGRADE',
}

function presentPosition(coordinate: Position, direction: Direction): PositionPayload {
  return { coordinate, orientation: orientationOf(direction) }
}

function presentCard(card: Card): CardPayload {
  return { id: card.id, instruction: card.instruction }
}

function presentProgram(registers: Registers): PrivateProgram {
  const program: readonly (CardPayload | null)[] = registers.slots.map((card) => card === null ? null : presentCard(card))
  return program as PrivateProgram
}

function presentRegister(view: RegisterView): PublicRegisterSlot {
  switch (view.kind) {
    case 'empty':
      return { status: 'EMPTY' }
    case 'hidden':
      return { status: 'HIDDEN' }
    case 'revealed':
      return { status: 'REVEALED', instruction: view.instruction }
  }
}

function presentRegisters(game: Game, player: Player): PublicRegisters {
  const registers: readonly PublicRegisterSlot[] = game.registerViewsFor(player.id).map(presentRegister)
  return registers as PublicRegisters
}

// A cell with no tile is not board, so it is simply absent from the payload
// and the client draws nothing there.
function presentTile(game: Game, x: number, y: number): TilePayload | undefined {
  const tile = game.board.getTile({ x: Integer(x), y: Integer(y) })
  if (tile === undefined) return undefined

  const walls = [...tile.walls].map(orientationOf)

  const common = {
    position: { x, y },
    ...(walls.length === 0 ? {} : { walls }),
    ...(tile.checkpointNumber === undefined
      ? {}
      : { checkpointNumber: tile.checkpointNumber }),
  }

  if (tile instanceof PushPanelTile) {
    return { ...common, type: tile.kind, direction: orientationOf(tile.direction), activeRegisters: tile.activeRegisters }
  }

  if (tile instanceof LaserTile) {
    return {
      ...common,
      type: tile.kind,
      laserOrientation: orientationOf(tile.orientation),
      laserStrength: tile.strength,
    }
  }

  if (tile instanceof ConveyorTile) {
    return {
      ...common,
      type: tile.kind,
      sprite: tile.sprite,
      direction: orientationOf(tile.direction),
    }
  }

  if (tile instanceof GearTile) return { ...common, type: tile.kind, rotation: tile.rotation }
  if (tile instanceof RebootTile) return { ...common, type: tile.kind, clearanceDirection: orientationOf(tile.clearanceDirection) }
  if (tile instanceof EnergyTile) {
    return { ...common, type: tile.kind, energyCube: game.hasEnergyCube({ x: Integer(x), y: Integer(y) }) }
  }

  if (tile.kind === 'EMPTY' || tile.kind === 'PIT' || tile.kind === 'START') {
    return {
      ...common,
      type: tile.kind,
    }
  }

  throw new Error(`Unsupported tile type at ${x},${y}: ${tile.kind}`)
}

export function presentPlayerState(game: Game, player: Player, username: string, connected: boolean): PlayerState {
  return {
    playerId: player.id,
    lastCheckpoint: player.lastCheckpoint,
    energy: player.energy,
    upgrades: player.upgrades.map(presentUpgradeCard),
    username,
    programSubmitted: game.hasSubmittedProgram(player.id),
    upgradeDone: game.hasMarkedUpgradeDone(player.id),
    connected,
    registers: presentRegisters(game, player),
  }
}

export function presentUpgradeCard(card: UpgradeCard): UpgradeCardPayload {
  return { cardId: card.id, upgrade: card.upgrade, kind: card.kind, cost: card.cost }
}

export function presentUpgradeUsed(gameId: GameId, used: UsedUpgrade): UpgradeUsed {
  return { gameId, playerId: used.playerId, card: presentUpgradeCard(used.card), energy: used.energy }
}

export function presentPublicGameState(
  game: Game,
  programmingTimer: ProgrammingTimer,
  seats: Iterable<{
    user: User
    player: Player
    colorHex: string
    robotDesignId: RobotDesignId
    connectionId: string | null
  }>,
  winner: Winner | null,
  proposals: readonly VoteProposal[] = [],
): PublicGameState {
  const tiles = Array.from({ length: game.board.height }, (_, y) =>
    Array.from({ length: game.board.width }, (_, x) => presentTile(game, x, y)),
  ).flat().filter((tile) => tile !== undefined)
  const decision = game.pendingDecisions?.decisions[0]
  const seated = [...seats]

  return {
    gameId: game.id,
    serverTime: Date.now(),
    programmingTimer,
    decisionPlayerId: game.pendingDecisions?.playerId ?? null,
    proposals,
    ...(decision?.kind === 'reboot' ? { rebootDecision: decision } : {}),
    checkpointCount: game.board.checkpointCount,
    currentRound: game.completedRounds + 1,
    players: seated.map(({ user, player, connectionId }) =>
      presentPlayerState(game, player, user.username, connectionId !== null)),
    antenna: game.board.antenna,
    board: {
      width: game.board.width,
      height: game.board.height,
      tiles,
    },
    robots: seated.map(({ player, colorHex, robotDesignId }) => {
      const { position, direction } = game.robotSnapshot(player.robot)
      return {
        robotId: player.robot.id,
        playerId: player.id,
        robotDesignId,
        colour: colorHex,
        position: presentPosition(position, direction),
      }
    }),
    phase: phases[game.lastActivePhase],
    paused: game.paused,
    aborted: game.aborted,
    winner,
    upgradeShop: presentUpgradeShop(game.upgradeShopState),
  }
}

export function presentUpgradeShop(shop: UpgradeShopState | null): UpgradeShopPayload | null {
  return shop && { cards: shop.cards.map(presentUpgradeCard), buyerId: shop.buyerId }
}

export function presentUpgradeShopChanged(gameId: GameId, shop: UpgradeShopState): UpgradeShopChanged {
  return { gameId, shop: presentUpgradeShop(shop)! }
}

export function presentUpgradeBought(gameId: GameId, bought: BoughtUpgrade): UpgradeBought {
  return { gameId, playerId: bought.playerId, card: presentUpgradeCard(bought.card), energy: bought.energy }
}

export function presentGameState(session: GameSession): PublicGameState {
  return presentPublicGameState(
    session.game, session.timerState(), session.seatsView(), session.winner, session.voteSummaries(),
  )
}

export function presentProgrammingTimer(gameId: GameId, timer: ProgrammingTimer): ProgramTimerChanged {
  return { gameId, serverTime: Date.now(), timer }
}

export function presentCardsDealt(
  gameId: GameId,
  playerId: PlayerId,
  hand: readonly Card[],
): CardsDealt {
  return { gameId, playerId, cards: hand.map(presentCard) }
}

export function presentInitialization(game: Game, player: Player, state: PublicGameState): GameInitialization {
  const decisionGroup = game.pendingDecisions
  return {
    ...(decisionGroup?.playerId === player.id && { decisionGroup }),
    outcome: 'JOINED',
    assignment: { gameId: game.id, playerId: player.id, robotId: player.robot.id },
    state,
    hand: presentCardsDealt(game.id, player.id, player.hand).cards,
    damageCounts: player.damageCounts,
    program: presentProgram(player.registers),
    programSubmitted: game.hasSubmittedProgram(player.id),
  }
}

export function presentRegistersChanged(
  gameId: GameId,
  playerId: PlayerId,
  views: readonly RegisterView[],
): RegistersChanged {
  const registers: readonly PublicRegisterSlot[] = views.map(presentRegister)
  return { gameId, playerId, registers: registers as RegistersChanged['registers'] }
}

export function presentProgramFinalized(
  gameId: GameId,
  program: CompletedProgram,
  reason: ProgramFinalized['reason'],
): ProgramFinalized {
  const cards: readonly CardPayload[] = program.cards.map(presentCard)
  return { gameId, playerId: program.playerId, reason, cards: cards as ProgramFinalized['cards'] }
}

export function presentRobotActionResolved(
  gameId: GameId,
  result: NextActionResult,
): RobotActionResolved {
  const { action, registerIndex, playerId } = result
  return {
    gameId,
    registerIndex,
    robotId: action.robotId,
    playerId,
    instruction: action.card.instruction,
    resolvedInstruction: action.resolvedInstruction ?? null,
    position: presentPosition(action.position, action.direction),
    pushedRobots: result.pushedRobots.map((robot) => ({
      robotId: robot.robotId,
      position: presentPosition(robot.position, robot.direction),
    })),
    reboots: result.reboots.map(presentRebootEffect),
    ...(result.rebootsStaged ? { rebootsStaged: result.rebootsStaged } : {}),
    ...(result.energy === undefined ? {} : { energy: result.energy }),
  }
}

// A chosen facing means the decision event already carried this reboot's animation.
function rebootPlaybackStatus(reboots: readonly RebootResult[]): { rebootsStaged?: true } {
  return reboots.some(({ direction }) => direction !== undefined) ? { rebootsStaged: true } : {}
}

export function presentRebootEffect({ robotId, fellAt, landedAt, direction, clearance, cause }: RebootResult): RebootEffect {
  return {
    robotId, fellAt, landedAt,
    ...(cause ? { cause } : {}),
    ...(direction === undefined ? {} : { orientation: orientationOf(direction) }),
    ...(clearance ? { clearance: {
      robotId: clearance.robotId,
      from: presentPosition(clearance.from, clearance.direction),
      to: presentPosition(clearance.to, clearance.direction),
    } } : {}),
  }
}

function presentEnvironmentRobot({ robotId, position, direction }: EnvironmentRobotState) {
  return { robotId, position: presentPosition(position, direction) }
}

export function presentBoardMovement(
  gameId: GameId, result: Extract<EnvironmentStepResult, { reboots: unknown }>,
): Extract<EnvironmentStepResolved, { reboots: unknown }> {
  return {
    gameId,
    ...(result.kind === 'PUSH_PANELS'
      ? { kind: result.kind, registerIndex: result.registerIndex, panels: result.panels }
      : { kind: result.kind }),
    robots: result.robots.map(presentEnvironmentRobot),
    reboots: result.reboots.map(presentRebootEffect), ...rebootPlaybackStatus(result.reboots),
  }
}

export function presentEnvironmentStepResolved(gameId: GameId, result: EnvironmentStepResult): EnvironmentStepResolved {
  const { kind } = result
  if (kind === 'CHECKPOINTS') return { gameId, kind, checkpointProgress: result.checkpointProgress }
  if (kind === 'LASERS' || kind === 'ROBOT_LASERS') {
    return {
      gameId, kind,
      beams: result.beams.map(({ origin, direction, strength, cells, end, robotId }) => ({
        origin: { x: origin.x, y: origin.y },
        orientation: orientationOf(direction),
        strength, cells, end,
        ...(robotId === undefined ? {} : { robotId }),
      })),
    }
  }
  if (kind === 'ENERGY') {
    return {
      gameId, kind,
      energyCollected: result.energyCollected.map(({ playerId, position: { x, y }, source, energy }) => ({
        playerId, position: { x, y }, source, energy,
      })),
    }
  }
  return kind === 'GEARS'
    ? { gameId, kind, robots: result.robots.map(presentEnvironmentRobot) }
    : presentBoardMovement(gameId, result)
}
