import type { RobotId } from '@/domain/game/ids'
import { Direction, rotateDirection } from '@/domain/game/spatial'

export class Robot {
  #direction: Direction

  constructor(
    readonly id: RobotId,
    direction: Direction,
  ) {
    this.#direction = direction
  }

  get direction(): Direction {
    return this.#direction
  }

  turn(quarterTurns: number): void {
    this.#direction = rotateDirection(this.#direction, quarterTurns)
  }
}
