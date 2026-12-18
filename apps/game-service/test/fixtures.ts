import { randomUUID } from 'node:crypto'
import type { Instruction } from '@robo-rally/game-events'
import type { Card } from '@/domain/game/Card'
import { Deck, HAND_SIZE } from '@/domain/game/Deck'
import { DECK_INSTRUCTIONS } from '@/domain/game/deckComposition'
import { Game } from '@/domain/game/Game'
import { cardSnapshot, type PlayerSnapshot } from '@/domain/game/GameSnapshot'
import { initialGame } from '@/domain/game/initialGame'
import { Board, type Antenna } from '@/domain/game/board/Board'
import { Player, STARTING_ENERGY } from '@/domain/game/Player'
import { Robot } from '@/domain/game/Robot'
import { UpgradeShop } from '@/domain/game/UpgradeShop'
import { Direction, orientationOf, type Position } from '@/domain/game/spatial'
import { EmptyTile, RebootTile, StartTile, type Tile } from '@/domain/game/board/Tile'

type RobotOverrides = Partial<{
  id: string
  direction: Direction
}>

export function createTestRobot(overrides: RobotOverrides = {}): Robot {
  return new Robot(
    overrides.id ?? randomUUID(),
    overrides.direction ?? Direction.NORTH,
  )
}

export function createTestPlayer(overrides: Partial<{
  id: string
  robot: Robot
  deck: Deck
}> = {}): Player {
  return new Player(
    overrides.id ?? randomUUID(),
    overrides.robot ?? createTestRobot(),
    overrides.deck ?? new Deck([]),
  )
}

export function instructionsOf(cards: readonly Card[]): readonly Instruction[] {
  return cards.map((card) => card.instruction)
}

export function createTestGame(options: {
  board: Board
  players?: readonly PlayerSnapshot[]
  name?: string
  upgradeShop?: UpgradeShop
}): Game {
  return Game.fromSnapshot({
    id: randomUUID(),
    name: options.name ?? 'Test game',
    board: options.board,
    snapshot: {
      completedRounds: 0,
      players: options.players ?? [],
      energyCubes: options.board.energyTiles.map(({ x, y }) => ({ x, y })),
      upgradeShop: (options.upgradeShop ?? UpgradeShop.withFullDeck()).snapshot,
    },
  })
}

// A game seated exactly as production seats one: standard decks on the map's start tiles.
export function createStandardTestGame(board: Board, playerCount: number, name = 'Test game'): Game {
  return Game.fromSnapshot({ id: randomUUID(), name, board, snapshot: initialGame(board, playerCount) })
}

export function createTestPlayerSnapshot(
  position: Position,
  overrides: Partial<{ id: string; direction: Direction; deck: Deck }> = {},
): PlayerSnapshot {
  const deck = overrides.deck ?? Deck.fromTemplate(DECK_INSTRUCTIONS)
  const hand = deck.draw(HAND_SIZE)
  return {
    playerId: overrides.id ?? randomUUID(),
    position: { x: position.x, y: position.y },
    orientation: orientationOf(overrides.direction ?? Direction.NORTH),
    lastCheckpoint: 0,
    energy: STARTING_ENERGY,
    upgrades: [],
    hand: hand.map(cardSnapshot),
    deck: deck.snapshot,
  }
}

export function createEmptyTileGrid(width: number, height: number): Tile[][] {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => new EmptyTile()))
}

type TestRebootTile = Position & { clearanceDirection?: Direction }

export function gridWithRebootTiles(tiles: readonly (readonly Tile[])[], ...positions: TestRebootTile[]): Tile[][] {
  const grid = tiles.map((row) => [...row])
  for (const { x, y, clearanceDirection } of positions) {
    grid[y][x] = new RebootTile(grid[y][x].walls, clearanceDirection)
  }
  return grid
}

export function gridWithStartTiles(tiles: readonly (readonly Tile[])[], ...positions: readonly Position[]): Tile[][] {
  const grid = tiles.map((row) => [...row])
  positions.forEach(({ x, y }, index) => {
    grid[y][x] = new StartTile(index + 1, grid[y][x].walls)
  })
  return grid
}

export function createTestBoard(
  tiles: readonly (readonly Tile[])[],
  antenna: Antenna,
  rebootTiles: TestRebootTile | readonly TestRebootTile[],
  startTiles: readonly Position[] = [],
): Board {
  const reboots = [rebootTiles].flat()
  return new Board(gridWithStartTiles(gridWithRebootTiles(tiles, ...reboots), ...startTiles), antenna)
}

export function programLeadingWith(cards: readonly Card[], instruction: Instruction): Card[] {
  const card = cards.find((candidate) => candidate.instruction === instruction)!
  return [card, ...cards.filter((candidate) => candidate !== card).slice(0, 4)]
}
