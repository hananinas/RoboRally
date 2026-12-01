import { randomUUID } from 'node:crypto'
import { err, ok, type Result } from 'neverthrow'
import type { PlayerId } from '@/domain/game/ids'

export type PendingDecision = Readonly<{
  id: string
  playerId: PlayerId
  options: readonly string[]
}>

// Activation finishes one action before starting another, so only one decision blocks it at a time.
export class PlayerDecision {
  private current?: { prompt: PendingDecision; answerIndex?: number }

  get pending(): PendingDecision | null {
    return this.current && this.current.answerIndex === undefined ? this.current.prompt : null
  }

  // The blocked action supplies the same ordered options each time it is advanced.
  request<Option extends string>(
    playerId: PlayerId, options: readonly Option[],
  ): Result<Option, PendingDecision> {
    const current = this.current ??= {
      prompt: Object.freeze({ id: randomUUID(), playerId, options: Object.freeze([...options]) }),
    }
    if (current.answerIndex === undefined) return err(current.prompt)
    this.current = undefined
    return ok(options[current.answerIndex])
  }

  respond(playerId: PlayerId, id: string, option: string): Result<void, 'INVALID_DECISION'> {
    const current = this.current
    if (!current || current.answerIndex !== undefined || current.prompt.id !== id || current.prompt.playerId !== playerId) {
      return err('INVALID_DECISION')
    }
    const index = current.prompt.options.indexOf(option)
    if (index === -1) return err('INVALID_DECISION')
    current.answerIndex = index
    return ok(undefined)
  }

  cancel(playerId?: PlayerId): void {
    if (playerId === undefined || this.current?.prompt.playerId === playerId) this.current = undefined
  }
}
