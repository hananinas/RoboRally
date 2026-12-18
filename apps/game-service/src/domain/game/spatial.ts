/*
 * Authors: 
 * Nathan Dane - s244832
 * Bence Gattyan - s204773
 * Malte Janssen - s254294
 */

import type { Orientation } from '@robo-rally/game-events'
import { Integer } from '@/numbers'

// Coordinates start at the top-left: x increases east, y increases south.
export type Position = Readonly<{ x: Integer; y: Integer }>

export function samePosition(a: Position, b: Position): boolean {
  return a.x === b.x && a.y === b.y
}

export function manhattanDistance(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

export enum Direction {
  NORTH = 0,
  WEST = 1,
  SOUTH = 2,
  EAST = 3,
}

const orientations: Record<Direction, Orientation> = {
  [Direction.NORTH]: 'NORTH',
  [Direction.EAST]: 'EAST',
  [Direction.SOUTH]: 'SOUTH',
  [Direction.WEST]: 'WEST',
}

export function orientationOf(direction: Direction): Orientation {
  return orientations[direction]
}

export function directionOf(orientation: Orientation): Direction {
  return Direction[orientation]
}

export function neighbour(position: Position, direction: Direction): Position {
  switch (direction) {
    case Direction.NORTH:
      return { x: position.x, y: Integer(position.y - 1) }
    case Direction.EAST:
      return { x: Integer(position.x + 1), y: position.y }
    case Direction.SOUTH:
      return { x: position.x, y: Integer(position.y + 1) }
    case Direction.WEST:
      return { x: Integer(position.x - 1), y: position.y }
  }
}

export function opposite(direction: Direction): Direction {
  return rotateDirection(direction, 2)
}

export function rotateDirection(direction: Direction, qTurns: number): Direction {
  return ((direction + qTurns) % 4) as Direction
}
