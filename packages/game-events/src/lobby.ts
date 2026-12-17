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
import type { User } from './payloads.js'

export const emptyRequestSchema = z.strictObject({}).readonly()
export const lobbyRequestSchema = z.strictObject({ lobbyId: z.uuid() }).readonly()
export const robotSelectionRequestSchema = z.strictObject({
  robotDesignId: z.string().trim().min(1),
  colorHex: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
}).readonly()
export const createLobbyRequestSchema = z.strictObject({
  mapId: z.uuid(),
  name: z.string().trim().min(1).max(50).optional(),
}).readonly()
export type EmptyRequest = z.infer<typeof emptyRequestSchema>
export type LobbyRequest = z.infer<typeof lobbyRequestSchema>
export type RobotDesignId = string
export type RobotSelectionRequest = z.infer<typeof robotSelectionRequestSchema>
export type MapId = string
export type CreateLobbyRequest = z.infer<typeof createLobbyRequestSchema>

export type MapSummary = Readonly<{
  id: MapId
  name: string
  difficulty: string
  gameLength: string
  width: number
  height: number
  checkpointCount: number
  retired: boolean
}>
export type ColorOption = Readonly<{
  hex: string
  name: string
}>
export type RobotDesign = Readonly<{
  id: RobotDesignId
  name: string
  sprite: string
  previewSize: number
  retired: boolean
}>
export type LobbySummary = Readonly<{
  lobbyId: string
  name: string
  mapId: MapId
  playerCount: number
  maxPlayers: number
}>
export type LobbyPlayer = User & Readonly<{
  robotDesignId: RobotDesignId
  colorHex: string
  /** False while the member's seat is held for them after a lost connection. */
  connected: boolean
}>
export type LobbyState = LobbySummary & Readonly<{
  ownerUserId: string
  players: readonly LobbyPlayer[]
}>
export type LobbyFailure = Readonly<{
  outcome: 'INVALID_REQUEST' | 'INTERNAL_ERROR'
    | 'LOBBY_NOT_FOUND' | 'NOT_A_MEMBER' | 'NOT_LOBBY_OWNER'
    | 'LOBBY_FULL' | 'ALREADY_HAS_MEMBERSHIP' | 'COLOUR_TAKEN'
}>
export type LobbyListResult = Readonly<{
  outcome: 'LOBBIES_FOUND'
  lobbies: readonly LobbySummary[]
}> | LobbyFailure
export type LobbyJoinResult = Readonly<{ outcome: 'LOBBY_JOINED'; lobby: LobbyState }> | LobbyFailure
export type LobbyLeaveResult = Readonly<{ outcome: 'LEFT' }> | LobbyFailure
export type RobotSelectionResult = Readonly<{ outcome: 'ROBOT_SELECTED' | 'COLOUR_TAKEN'; lobby: LobbyState }> | LobbyFailure
export type LobbyStartResult =
  | Readonly<{ outcome: 'STARTED'; gameId: string }>
  | Readonly<{ outcome: 'LOBBY_MEMBER_DISCONNECTED' }>
  | LobbyFailure
