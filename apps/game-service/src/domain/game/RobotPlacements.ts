/*
 * Authors: 
 * Malte Janssen - s254294
 * Nathan Dane - s244832
 * Bence Gattyan - s204773
 *
 * Other Contributors:
 * Abid - s252729
 */


import type { Board } from '@/domain/game/board/Board'
import type { RobotId } from '@/domain/game/ids'
import { manhattanDistance, neighbour, samePosition, type Direction, type Position } from '@/domain/game/spatial'
import { Integer } from '@/numbers'

// Issue #273: a moving robot may push at most this many robots in a single step.
// If more robots are lined up behind the pushed ones, the whole step is blocked.
export const PUSH_LIMIT = 1

export class RobotPlacements {
  readonly #board: Board
  readonly #positions = new Map<RobotId, Position>()

  constructor(board: Board) {
    this.#board = board
  }

  place(robotId: RobotId, position: Position): void {
    if (this.#board.getTile(position) === undefined) {
      throw new RangeError('Robot position must be on the board')
    }
    this.#requirePlaceable(position)
    if (this.#positions.has(robotId)) {
      throw new Error(`Robot ${robotId} is already on the board`)
    }
    if (this.occupantAt(position) !== undefined) {
      throw new Error('Tile is already occupied')
    }

    this.#moveTo(robotId, position)
  }

  relocate(robotId: RobotId, position: Position): void {
    if (!this.#positions.has(robotId)) {
      throw new Error(`Robot ${robotId} is not on the board`)
    }
    this.#requirePlaceable(position)
    const occupant = this.occupantAt(position)
    if (occupant !== undefined && occupant !== robotId) {
      throw new Error('Tile is already occupied')
    }
    this.#moveTo(robotId, position)
  }

  remove(robotId: RobotId): void {
    this.#positions.delete(robotId)
  }

  positionOf(robotId: RobotId): Position {
    const position = this.#positions.get(robotId)
    if (!position) {
      throw new Error(`Robot ${robotId} is not on the board`)
    }
    return { ...position }
  }

  occupantAt(position: Position): RobotId | undefined {
    for (const [robotId, occupiedPosition] of this.#positions) {
      if (samePosition(occupiedPosition, position)) {
        return robotId
      }
    }
    return undefined
  }

  nearestFreePosition(origin: Position): Position | undefined {
    const occupied = new Set([...this.#positions.values()].map((position) => this.#keyOf(position)))
    let nearest: Position | undefined
    let nearestDistance = Infinity
    for (let y = 0; y < this.#board.height; y++) {
      for (let x = 0; x < this.#board.width; x++) {
        const position = { x: Integer(x), y: Integer(y) }
        if (!this.#board.allowsPlacement(position) || occupied.has(this.#keyOf(position))) continue
        const distance = manhattanDistance(position, origin)
        if (distance < nearestDistance) {
          nearest = position
          nearestDistance = distance
        }
      }
    }
    return nearest
  }

  // One atomic step. Pushes at most PUSH_LIMIT robots; a longer line blocks the step.
  // Return displaced robots farthest first for entry effects.
  push(robotId: RobotId, direction: Direction): readonly RobotId[] {
    const chain = [robotId]
    let position = this.positionOf(robotId)
    while (true) {
      if (this.#board.blocksMovementFrom(position, direction)) return []
      const nextPosition = neighbour(position, direction)
      const occupant = this.occupantAt(nextPosition)
      if (occupant === undefined) break
      if (chain.length > PUSH_LIMIT) return []
      chain.push(occupant)
      position = nextPosition
    }

    chain.reverse()
    for (const id of chain) {
      this.#moveTo(id, neighbour(this.positionOf(id), direction))
    }
    return chain
  }

  // Validate against the starting positions before committing any move.
  moveSimultaneously(moves: readonly { robotId: RobotId; travelDirection: Direction }[]): void {
    const movers = new Set(moves.map(({ robotId }) => robotId))
    if (movers.size !== moves.length) throw new Error('Each robot may move only once per batch')

    const destinations = new Set<string>()
    const placements = moves.map(({ robotId, travelDirection }) => {
      const origin = this.positionOf(robotId)
      if (this.#board.blocksMovementFrom(origin, travelDirection)) {
        throw new Error('Simultaneous moves cannot cross a wall or enter the antenna')
      }
      const position = neighbour(origin, travelDirection)
      const key = this.#keyOf(position)
      if (destinations.has(key)) throw new Error('Simultaneous moves must have distinct destinations')
      destinations.add(key)

      const occupant = this.occupantAt(position)
      if (occupant !== undefined && !movers.has(occupant)) {
        throw new Error('Simultaneous moves cannot displace a stationary robot')
      }
      return { robotId, position }
    })
    for (const { robotId, position } of placements) this.#moveTo(robotId, position)
  }

  #requirePlaceable(position: Position): void {
    if (!this.#board.allowsPlacement(position)) {
      throw new RangeError('Robots cannot be placed on pits or the priority antenna')
    }
  }

  #moveTo(robotId: RobotId, position: Position): void {
    this.#positions.set(robotId, { ...position })
  }

  #keyOf(position: Position): string {
    return `${position.x},${position.y}`
  }
}
