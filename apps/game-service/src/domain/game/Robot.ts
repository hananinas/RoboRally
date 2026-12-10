import type { RobotSpriteId } from '@robo-rally/game-events'
import type { RobotId } from '@/domain/game/ids'
import { Direction, rotateDirection } from '@/domain/game/spatial'

export class Robot {
  #direction: Direction

  constructor(
    readonly id: RobotId,
    direction: Direction,
    readonly colour: string,
    readonly robotSpriteId: RobotSpriteId,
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
