/*
 * Authors:
 * Bence Gattyan - s204773
 * Nathan Dane - s244832
 */

import { runCommand, type ActionDeps } from './runCommand.ts'

/** Leaves whatever the player is in: the lobby, the assembly (only detaching, so the game can be reopened) or the game. */
export function createLeave({ store, commands }: ActionDeps) {
  return async function leave(): Promise<void> {
    await runCommand(store, async () => {
      const { membership, game } = store.state
      const result = membership.status === 'in-lobby'
        ? await commands.lobby.leave()
        : membership.status === 'in-assembly'
          ? await commands.assembly.detach()
          : game.assignment ? await commands.game.leave() : undefined
      return result?.outcome === 'LEFT' || result?.outcome === 'DETACHED' || result?.outcome === 'GAME_NOT_FOUND'
        ? { type: 'left' } : { type: 'sync-requested' }
    })
  }
}
