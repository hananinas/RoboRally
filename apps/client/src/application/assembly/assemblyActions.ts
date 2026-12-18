/*
 * Authors:
 * Bence Gattyan - s204773
 * Nathan Dane - s244832
 */

import { afterStart, runCommand, type ActionDeps } from '../runCommand.ts'

/** The actions of an assembly: the waiting room of a reopened saved game. */
export function createAssemblyActions({ store, commands }: ActionDeps) {
  async function reopen(gameId: string): Promise<void> {
    await runCommand(store, async () => ({
      type: 'reopen-result', result: await commands.assembly.reopen(gameId),
    }))
  }

  async function start(absentUserIds: string[]): Promise<void> {
    if (store.state.membership.status !== 'in-assembly') return
    await runCommand(store, async () => afterStart(store, (await commands.assembly.start(absentUserIds)).outcome), 'resync-unless-in-game')
  }

  return { reopen, start }
}
