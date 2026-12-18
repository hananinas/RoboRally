/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 * Nathan Dane - s244832
 * Malte Janssen - s254294
 * Pratha - s261483
 * Hanan Choudhary Hadayat- s253866
 * Eirik Sigurstein - s242338
 * Charlie Goddard - s245415
 */

import { z } from 'zod'
import type { MapId, RobotDesignId } from './lobby.js'
import type { GameId, UserId } from './payloads.js'

export const gameRequestSchema = z.strictObject({ gameId: z.uuid() }).readonly()
export type GameRequest = z.infer<typeof gameRequestSchema>

export type ResumableGame = Readonly<{
  gameId: GameId
  name: string
  mapId: MapId
  roundCount: number
  lastPlayedAt: number
  playerCount: number
  assembling: boolean
}>

export type GameEnding = 'FINISHED' | 'ABANDONED' | 'ABORTED'

export type PastGame = Readonly<{
  gameId: GameId
  name: string
  mapId: MapId
  roundCount: number
  endedAt: number
  ending: GameEnding
  won: boolean
  winnerUsername: string | null
}>

export type PastGamePlayer = Readonly<{
  username: string
  robotDesignId: RobotDesignId
  colorHex: string
  lastCheckpoint: number
  left: boolean
  winner: boolean
}>

export type PastGameDetail = Readonly<{
  game: PastGame
  players: readonly PastGamePlayer[]
}>

export type SeatPresence = 'CONNECTED' | 'RECONNECTING' | 'ABSENT'

export type AssemblySeat = Readonly<{
  userId: UserId
  username: string
  robotDesignId: RobotDesignId
  colorHex: string
  lastCheckpoint: number
  presence: SeatPresence
}>

export type AssemblyView = Readonly<{
  gameId: GameId
  name: string
  mapId: MapId
  roundCount: number
  ownerUserId: UserId
  seats: readonly AssemblySeat[]
}>

export type AssemblyUpdated = Readonly<{ assembly: AssemblyView }>

export type AssemblyClosed = Readonly<{ gameId: GameId }>

export const startRequestSchema = z.strictObject({
  absentUserIds: z.array(z.string()).optional(),
}).readonly()
export type StartRequest = z.infer<typeof startRequestSchema>

export type StartResult = Readonly<{
  outcome: 'STARTED' | 'ROSTER_CHANGED' | 'MEMBER_RECONNECTING' | 'NOT_OWNER' | 'NOT_A_MEMBER'
    | 'INVALID_REQUEST' | 'INTERNAL_ERROR'
}>

export type DetachResult = Readonly<{
  outcome: 'DETACHED' | 'NOT_A_MEMBER' | 'INVALID_REQUEST' | 'INTERNAL_ERROR'
}>

export type ReopenResult =
  | Readonly<{ outcome: 'ASSEMBLING'; assembly: AssemblyView }>
  | Readonly<{
    outcome: 'NOT_A_MEMBER' | 'NO_LONGER_A_MEMBER' | 'GAME_ENDED' | 'ALREADY_HAS_MEMBERSHIP'
      | 'BOARD_UNAVAILABLE' | 'GAME_NOT_FOUND' | 'INVALID_REQUEST' | 'INTERNAL_ERROR'
  }>
