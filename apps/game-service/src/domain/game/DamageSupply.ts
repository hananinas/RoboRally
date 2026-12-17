/*
 * Author: Nathan Dane - s244832
 */

import { randomUUID } from 'node:crypto'
import { damageInstructions, type DamageInstruction } from '@robo-rally/game-events'
import { Card } from '@/domain/game/Card'

const STOCK = { SPAM: 38, TROJAN_HORSE: 12, WORM: 6, VIRUS: 18 }
export const DAMAGE_CARD_COUNT = Object.values(STOCK).reduce((total, count) => total + count, 0)

export class DamageSupply {
  #remaining: Record<DamageInstruction, number> = { ...STOCK }

  restore(snapshot: Readonly<Record<DamageInstruction, number>> | undefined): void {
    this.#remaining = { ...(snapshot ?? STOCK) }
  }

  get snapshot(): Readonly<Record<DamageInstruction, number>> {
    return { ...this.#remaining }
  }

  get available(): DamageInstruction[] {
    return damageInstructions.filter((type) => this.#remaining[type] > 0)
  }

  draw(instruction: DamageInstruction): Card | undefined {
    if (this.#remaining[instruction] === 0) return undefined
    this.#remaining[instruction]--
    return new Card(randomUUID(), instruction)
  }

  replenish(instruction: DamageInstruction): void {
    this.#remaining[instruction]++
  }
}
