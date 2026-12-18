/*
 * Author: Bence Gattyan - s204773
 */

import { createAssemblyActions } from './assembly/assemblyActions.ts'
import type { ActionDeps } from './runCommand.ts'
import { createGameActions } from './game/gameActions.ts'
import { createLeave } from './leave.ts'
import { createLobbyActions } from './lobby/lobbyActions.ts'
import { createResync, type ResyncOptions } from './resync.ts'

/** Everything the player can do, as operations on the session. */
export function createActions(deps: ActionDeps, options: ResyncOptions) {
  const game = createGameActions(deps)
  const { resync, keepSynced } = createResync(deps, options)

  return {
    lobby: createLobbyActions(deps),
    assembly: createAssemblyActions(deps),
    game,
    leave: createLeave(deps),
    resync,
    /** Starts the work that goes on by itself: finding out where the player is, and keeping the game in step. */
    watch(): () => void {
      const stopSyncing = keepSynced()
      const stopGame = game.keepInStep()
      return () => { stopSyncing(); stopGame() }
    },
  }
}

export type Actions = ReturnType<typeof createActions>
