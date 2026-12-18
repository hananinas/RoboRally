/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 */

import type { ClientToServerEvents, RegisterCardIds } from '@robo-rally/game-events'

export type Acknowledged = {
  [E in keyof ClientToServerEvents]: ClientToServerEvents[E] extends
  (payload: infer Payload, acknowledge: (result: infer Result) => void) => void
    ? { payload: Payload, result: Result } : never
}

export type CommandPayload<E extends keyof Acknowledged> = Acknowledged[E]['payload']
export type CommandResult<E extends keyof Acknowledged> = Acknowledged[E]['result']

type Reply<E extends keyof Acknowledged> = Promise<CommandResult<E>>

/**
 * Every command the client can send, grouped by the prefix of its wire name.
 * Each one resolves with the server's acknowledgement and rejects when none arrives in time.
 */
export type Commands = Readonly<{
  membership: Readonly<{
    get: () => Reply<'membership.get'>
  }>
  lobby: Readonly<{
    list: () => Reply<'lobby.list'>
    create: (mapId: CommandPayload<'lobby.create'>['mapId'], name: string) => Reply<'lobby.create'>
    join: (lobbyId: string) => Reply<'lobby.join'>
    selectRobot: (
      robotDesignId: CommandPayload<'lobby.selectRobot'>['robotDesignId'], colorHex?: string,
    ) => Reply<'lobby.selectRobot'>
    start: () => Reply<'lobby.start'>
    leave: () => Reply<'lobby.leave'>
  }>
  assembly: Readonly<{
    reopen: (gameId: string) => Reply<'game.reopen'>
    /** `absentUserIds` are the seat-holders the owner resumes without. */
    start: (absentUserIds: string[]) => Reply<'game.start'>
    detach: () => Reply<'game.detach'>
  }>
  game: Readonly<{
    updateRegisters: (cardIds: RegisterCardIds) => Reply<'game.updateRegisters'>
    submitDecisions: (submission: CommandPayload<'game.submitDecisions'>) => Reply<'game.submitDecisions'>
    vote: (proposalId: string, inFavour: boolean) => Reply<'game.vote'>
    leave: () => Reply<'game.leave'>
    getClock: () => Reply<'clock.get'>
  }>
  program: Readonly<{
    submit: (submission: CommandPayload<'program.submit'>) => Reply<'program.submit'>
  }>
  upgrade: Readonly<{
    buy: (cardId: string) => Reply<'upgrade.buy'>
    use: (cardId: string) => Reply<'upgrade.use'>
    done: () => Reply<'upgrade.done'>
  }>
}>
