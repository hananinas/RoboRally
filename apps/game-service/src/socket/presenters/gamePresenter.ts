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
  PlayerConnectionChanged,
  PrivateProgram,
  PublicGameState,
  VoteProposal,
  PublicRegisters,
  PublicRegisterSlot,
  RegistersChanged,
  User,
  Winner,
  RobotActionResolved,
  PlayerState,
  Tile as TilePayload,
} from '@robo-rally/game-events'
import {
  orientationOf,
  type Card,
  type CompletedProgram,
  type Direction,
  type Game,
  type GameId,
  type GamePhase,
  type NextActionResult,
  type Player,
  type Position,
  type PlayerId,
  type RegisterView,
  type Registers,
} from '@/domain/game/index'
import { Integer } from '@/numbers'
import type { EnvironmentStepResult } from '@/domain/game/Game'
import { ConveyorTile, GearTile, LaserTile } from '@/domain/game/Tile'

const phases: Record<GamePhase, GamePhasePayload> = {
  programming: 'PROGRAMMING',
  activation: 'EXECUTING',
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
  const registers: readonly PublicRegisterSlot[] = game.registerViewsFor(player).map(presentRegister)
  return registers as PublicRegisters
}

function presentTile(game: Game, x: number, y: number): TilePayload {
  const tile = game.board.getTile({ x: Integer(x), y: Integer(y) })
  if (tile === undefined) {
    throw new Error(`Missing tile at ${x},${y}`)
  }

  const walls = [...tile.walls].map(orientationOf)

  const common = {
    position: { x, y },
    ...(walls.length === 0 ? {} : { walls }),
    ...(tile.checkpointNumber === undefined
      ? {}
      : { checkpointNumber: tile.checkpointNumber }),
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

  if (tile.kind === 'EMPTY' || tile.kind === 'PIT' || tile.kind === 'REBOOT' || tile.kind === 'START') {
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
    username,
    programSubmitted: game.hasSubmittedProgram(player.id),
    connected,
    registers: presentRegisters(game, player),
  }
}

export function presentWinner(playerId: PlayerId, username: string): Winner {
  return { playerId, username }
}

export function presentPublicGameState(
  game: Game,
  programmingTimer: ProgrammingTimer,
  seats: Iterable<{ user: User; player: Player; connectionId: string | null }>,
  winner: Winner | null,
  proposals: readonly VoteProposal[] = [],
): PublicGameState {
  const tiles = Array.from({ length: game.board.height }, (_, y) =>
    Array.from({ length: game.board.width }, (_, x) => presentTile(game, x, y)),
  ).flat()

  return {
    gameId: game.id,
    serverTime: Date.now(),
    programmingTimer,
    decisionPlayerId: game.pendingDecisions?.playerId ?? null,
    proposals,
    checkpointCount: game.board.checkpointCount,
    players: [...seats].map(({ user, player, connectionId }) =>
      presentPlayerState(game, player, user.username, connectionId !== null)),
    antenna: game.board.antenna,
    board: {
      width: game.board.width,
      height: game.board.height,
      tiles,
    },
    robots: game.players.map((player) => ({
      robotId: player.robot.id,
      playerId: player.id,
      robotSpriteId: player.robot.robotSpriteId,
      colour: player.robot.colour,
      position: presentPosition(game.getRobotPosition(player.robot.id), player.robot.direction),
    })),
    phase: phases[game.lastActivePhase],
    paused: game.paused,
    aborted: game.aborted,
    winner,
  }
}

export function presentProgrammingTimer(gameId: GameId, timer: ProgrammingTimer): ProgramTimerChanged {
  return { gameId, serverTime: Date.now(), timer }
}

export function presentCardsDealt(
  gameId: GameId,
  player: Player,
): CardsDealt {
  return { gameId, playerId: player.id, cards: player.hand.map(presentCard) }
}

export function presentInitialization(game: Game, player: Player, state: PublicGameState): GameInitialization {
  const decisionGroup = game.pendingDecisions
  return {
    ...(decisionGroup?.playerId === player.id && { decisionGroup }),
    outcome: 'JOINED',
    assignment: { gameId: game.id, playerId: player.id, robotId: player.robot.id },
    state,
    hand: presentCardsDealt(game.id, player).cards,
    program: presentProgram(player.registers),
    programSubmitted: game.hasSubmittedProgram(player.id),
  }
}

export function presentRegistersChanged(game: Game, player: Player): RegistersChanged {
  const registers = presentRegisters(game, player) as RegistersChanged['registers']
  return { gameId: game.id, playerId: player.id, registers }
}

export function presentPlayerConnectionChanged(game: Game, player: Player, connected: boolean): PlayerConnectionChanged {
  return { gameId: game.id, playerId: player.id, connected, paused: game.paused }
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
  game: Game,
  result: NextActionResult,
): RobotActionResolved {
  const { action, registerIndex } = result
  const player = game.players.find((candidate) => candidate.robot.id === action.robotId)
  if (!player) throw new Error(`Missing owner for robot ${action.robotId}`)
  return {
    gameId: game.id,
    registerIndex,
    robotId: action.robotId,
    playerId: player.id,
    instruction: action.card.instruction,
    resolvedInstruction: action.resolvedInstruction ?? null,
    position: presentPosition(action.position, action.direction),
    pushedRobots: result.pushedRobots.map((robot) => ({
      robotId: robot.robotId,
      position: presentPosition(robot.position, robot.direction),
    })),
    reboots: result.reboots.map(({ robotId, fellAt, landedAt }) => ({
      robotId,
      fellAt: { x: fellAt.x, y: fellAt.y },
      landedAt: { x: landedAt.x, y: landedAt.y },
    })),
  }
}

export function presentEnvironmentStepResolved(gameId: GameId, result: EnvironmentStepResult): EnvironmentStepResolved {
  const { kind } = result
  if (kind === 'CHECKPOINTS') return { gameId, kind, checkpointProgress: result.checkpointProgress }
  if (kind === 'LASERS') {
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
  const robots = result.robots.map(({ robotId, position, direction }) => ({
    robotId,
    position: presentPosition(position, direction),
  }))
  return kind === 'CONVEYORS' ? { gameId, kind, robots, reboots: result.reboots } : { gameId, kind, robots }
}
