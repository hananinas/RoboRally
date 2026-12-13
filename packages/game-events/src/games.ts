import type { MapReference, RobotDesignId } from './lobby.js'
import type { GameId } from './payloads.js'

export type ResumableGame = Readonly<{
  gameId: GameId
  name: string
  map: MapReference
  roundCount: number
  lastPlayedAt: number
  playerCount: number
}>

export type GameEnding = 'FINISHED' | 'ABANDONED' | 'ABORTED'

export type PastGame = Readonly<{
  gameId: GameId
  name: string
  map: MapReference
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
