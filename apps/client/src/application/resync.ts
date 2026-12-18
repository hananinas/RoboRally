/*
 * Author: Bence Gattyan - s204773
 */

import { runCommand, type ActionDeps } from './runCommand.ts'

const CONFLICT_RETRY_MS = 500
const MAX_CONFLICT_RETRIES = 10

export type ResyncOptions = Readonly<{
  /** Whether the player prefers reduced motion, stamped on the game they are found to be in. */
  reducedMotion: () => boolean
  wait?: (milliseconds: number) => Promise<void>
}>

const sleep = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds))

/**
 * Asks the service where the player is. A previous connection of the same player may still be
 * closing, so a conflict is retried for a few seconds before it is reported.
 */
export function createResync({ store, commands }: ActionDeps, { reducedMotion, wait = sleep }: ResyncOptions) {
  async function resync(): Promise<void> {
    await runCommand(store, async () => {
      const epoch = store.epoch
      let result = await commands.membership.get()
      for (let retry = 0; retry < MAX_CONFLICT_RETRIES && result.outcome === 'ALREADY_HAS_MEMBERSHIP'; retry++) {
        await wait(CONFLICT_RETRY_MS)
        if (store.epoch !== epoch || !store.state.connected) return undefined
        result = await commands.membership.get()
      }
      return { type: 'membership-result', result, reducedMotion: reducedMotion() }
    }, 'report-timeout')
  }

  /** Keeps asking whenever the session is waiting to be told where the player is. Returns the function that stops. */
  function keepSynced(): () => void {
    const askIfWaiting = () => {
      const { membership, connected, busy } = store.state
      if (membership.status === 'resyncing' && connected && !busy) void resync()
    }
    askIfWaiting()
    return store.subscribe(askIfWaiting)
  }

  return { resync, keepSynced }
}
