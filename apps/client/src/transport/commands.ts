/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 * Hanan Choudhary Hadayat- s253866
 * Pratha - s261483
 */

import type { RegisterCardIds } from '@robo-rally/game-events'
import type { Acknowledged, CommandPayload, CommandResult, Commands } from '../application/commands.ts'
import { ACKNOWLEDGEMENT_TIMEOUT_MS, type GameSocket } from './socket.ts'

/**
 * Sends one command and resolves with the server's acknowledgement.
 * Rejects when no acknowledgement arrives within `ACKNOWLEDGEMENT_TIMEOUT_MS`.
 * This is the only place that calls `socket.timeout(...)`.
 */
function ask<E extends keyof Acknowledged>(
  socket: GameSocket, event: E, payload: CommandPayload<E>,
): Promise<CommandResult<E>> {
  const timed = socket.timeout(ACKNOWLEDGEMENT_TIMEOUT_MS) as unknown as {
    emitWithAck(event: E, payload: CommandPayload<E>): Promise<CommandResult<E>>
  }
  return timed.emitWithAck(event, payload)
}

/** Every command the client can send, grouped by the prefix of its wire name. */
export function createCommands(socket: GameSocket): Commands {
  return {
    membership: {
      get: () => ask(socket, 'membership.get', {}),
    },
    lobby: {
      list: () => ask(socket, 'lobby.list', {}),
      create: (mapId: CommandPayload<'lobby.create'>['mapId'], name: string) =>
        ask(socket, 'lobby.create', { mapId, name }),
      join: (lobbyId: string) => ask(socket, 'lobby.join', { lobbyId }),
      selectRobot: (
        robotDesignId: CommandPayload<'lobby.selectRobot'>['robotDesignId'], colorHex?: string,
      ) => ask(socket, 'lobby.selectRobot', { robotDesignId, ...(colorHex !== undefined ? { colorHex } : {}) }),
      start: () => ask(socket, 'lobby.start', {}),
      leave: () => ask(socket, 'lobby.leave', {}),
    },
    assembly: {
      reopen: (gameId: string) => ask(socket, 'game.reopen', { gameId }),
      start: (absentUserIds) => ask(socket, 'game.start', { absentUserIds }),
      detach: () => ask(socket, 'game.detach', {}),
    },
    game: {
      updateRegisters: (cardIds: RegisterCardIds) => ask(socket, 'game.updateRegisters', { cardIds }),
      submitDecisions: (submission: CommandPayload<'game.submitDecisions'>) =>
        ask(socket, 'game.submitDecisions', submission),
      vote: (proposalId: string, inFavour: boolean) => ask(socket, 'game.vote', { proposalId, inFavour }),
      leave: () => ask(socket, 'game.leave', {}),
      getClock: () => ask(socket, 'clock.get', {}),
    },
    program: {
      submit: (submission: CommandPayload<'program.submit'>) => ask(socket, 'program.submit', submission),
    },
    upgrade: {
      buy: (cardId) => ask(socket, 'upgrade.buy', { cardId }),
      use: (cardId) => ask(socket, 'upgrade.use', { cardId }),
      done: () => ask(socket, 'upgrade.done', {}),
    },
  }
}
