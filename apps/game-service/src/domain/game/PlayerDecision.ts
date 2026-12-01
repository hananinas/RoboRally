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
  private current?: { prompt: PendingDecision; answer?: string }

  get pending(): PendingDecision | null {
    return this.current && this.current.answer === undefined ? this.current.prompt : null
  }

  request<Option extends string>(
    playerId: PlayerId, options: readonly Option[],
  ): Result<Option, PendingDecision> {
    const prompt = this.current?.prompt
    if (prompt && (prompt.playerId !== playerId || prompt.options.length !== options.length
      || options.some((option) => !prompt.options.includes(option)))) {
      this.current = undefined
    }
    const current = this.current ??= {
      prompt: Object.freeze({ id: randomUUID(), playerId, options: Object.freeze([...options]) }),
    }
    const answer = options.find((option) => option === current.answer)
    if (answer === undefined) return err(current.prompt)
    this.current = undefined
    return ok(answer)
  }

  respond(playerId: PlayerId, id: string, option: string): Result<void, 'INVALID_DECISION'> {
    const current = this.current
    if (!current || current.answer !== undefined || current.prompt.id !== id
      || current.prompt.playerId !== playerId || !current.prompt.options.includes(option)) {
      return err('INVALID_DECISION')
    }
    current.answer = option
    return ok(undefined)
  }

  cancel(playerId?: PlayerId): void {
    if (playerId === undefined || this.current?.prompt.playerId === playerId) this.current = undefined
  }
}
