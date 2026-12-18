/*
 * Authors:
 * Bence Gattyan - s204773
 * Pratha - s261483
 * Nathan Dane - s244832
 */

import type { LobbySummary, MapId, RobotDesignId } from '@robo-rally/game-events'
import { afterStart, canRun, runCommand, type ActionDeps } from '../runCommand.ts'
import type { SessionEvent } from '../session.ts'

export type LobbyListing =
  | Readonly<{ lobbies: readonly LobbySummary[] }>
  | Readonly<{ error: string }>

export function createLobbyActions({ store, commands }: ActionDeps) {
  let latestListing = 0

  async function join(lobbyId: string): Promise<void> {
    if (!canRun(store)) return
    store.send({ type: 'lobby-requested', lobbyId })
    await runCommand(store, async () => ({ type: 'lobby-result', result: await commands.lobby.join(lobbyId) }))
  }

  async function create(mapId: MapId, name: string): Promise<void> {
    if (!canRun(store)) return
    store.send({ type: 'lobby-requested', lobbyId: null })
    await runCommand(store, async () => ({
      type: 'lobby-result', result: await commands.lobby.create(mapId, name),
    }))
  }

  /** Whether the player now holds the robot they asked for. */
  async function selectRobot(robotDesignId: RobotDesignId, colorHex?: string): Promise<boolean> {
    if (store.state.membership.status !== 'in-lobby') return false
    const held = { value: false }
    const answered = await runCommand(store, async () => {
      const result = await commands.lobby.selectRobot(robotDesignId, colorHex)
      if (result.outcome === 'ROBOT_SELECTED') {
        held.value = true
        return { type: 'lobby.updated', payload: { lobby: result.lobby } }
      }
      const error: SessionEvent = { type: 'error', error: result.outcome }
      // `COLOUR_TAKEN` is also a lobby failure, which carries no lobby.
      return result.outcome === 'COLOUR_TAKEN' && 'lobby' in result
        ? [{ type: 'lobby.updated', payload: { lobby: result.lobby } }, error]
        : error
    }, 'resync-and-report-timeout')
    return answered && held.value
  }

  async function start(): Promise<void> {
    if (store.state.membership.status !== 'in-lobby') return
    await runCommand(store, async () => afterStart(store, (await commands.lobby.start()).outcome), 'resync-unless-in-game')
  }

  /** The lobbies to choose from, or why there are none. Null when the answer is no longer wanted. */
  async function list(): Promise<LobbyListing | null> {
    if (!store.state.connected) return null
    const request = ++latestListing
    const epoch = store.epoch
    const wanted = () => request === latestListing && store.epoch === epoch &&
      store.state.membership.status === 'browsing'
    try {
      const result = await commands.lobby.list()
      if (!wanted()) return null
      return result.outcome === 'LOBBIES_FOUND' ? { lobbies: result.lobbies } : { error: result.outcome }
    } catch {
      return wanted() ? { error: 'TIMEOUT' } : null
    }
  }

  return { join, create, selectRobot, start, list }
}
