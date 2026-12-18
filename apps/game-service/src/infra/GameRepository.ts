/*
 * Authors:
 * Malte Janssen - s254294
 * Abid - s252729
 */

import type { DatabaseSync } from 'node:sqlite'
import { err, ok, type Result } from 'neverthrow'
import type {
  GameEnding, Instruction, Orientation, PastGame, PastGameDetail, PastGamePlayer, ResumableGame, RobotDesignId,
} from '@robo-rally/game-events'
import { UpgradeShop, type GameId, type PlayerId, type PlayerSnapshot, type UpgradeCardSnapshot, type UpgradeShopSnapshot } from '@/domain/game/index'

export type StoredSeat = Readonly<{
  userId: string
  username: string
  colorHex: string
  robotDesignId: RobotDesignId
  player: PlayerSnapshot
}>

export type StoredGame = Readonly<{
  id: GameId
  name: string
  mapId: string
  completedRounds: number
  seats: readonly StoredSeat[]
  upgradeShop: UpgradeShopSnapshot
  // Energy tiles that still hold their cube.
  energyCubes: readonly Readonly<{ x: number; y: number }>[]
}>

export type LoadGameError = 'GAME_NOT_FOUND' | 'GAME_ENDED'

export type SeatError = 'NOT_A_MEMBER' | 'NO_LONGER_A_MEMBER'

export type GameRepository = Readonly<{
  requireSeat: (gameId: GameId, userId: string) => Result<void, SeatError>
  loadGame: (gameId: GameId) => Result<StoredGame, LoadGameError>
  saveRound: (game: StoredGame) => void
  saveFinished: (game: StoredGame, winnerPlayerId: PlayerId) => void
  saveAbandoned: (gameId: GameId) => void
  saveAborted: (gameId: GameId) => void
  markPlayerLeft: (gameId: GameId, playerId: PlayerId) => void
}>

export type StoredResumableGame = Omit<ResumableGame, 'assembling'>

export type GameLibrary = Readonly<{
  loadResumableGames: (userId: string) => readonly StoredResumableGame[]
  loadPastGames: (userId: string) => readonly PastGame[]
  loadPastGameDetail: (userId: string, gameId: GameId) => PastGameDetail | undefined
}>

type Pile = 'hand' | 'draw' | 'discard'

type GameStatus = 'in_progress' | 'finished' | 'abandoned' | 'aborted'

const IN_PROGRESS: GameStatus = 'in_progress'

type StoredGameRow = Readonly<{
  id: string
  name: string
  map_id: string
  status: GameStatus
  round_count: number
  replace_unsold: number | null
}>

type StoredSeatRow = Readonly<{
  player_id: string
  user_id: string
  username: string
  color_hex: string
  robot_design_id: string
  position_x: number
  position_y: number
  orientation: Orientation
  last_checkpoint: number
  energy: number
}>

type StoredEnergyCubeRow = Readonly<{
  x: number
  y: number
}>

type UpgradePile = 'shop' | 'draw' | 'discard' | 'owned'

type StoredUpgradeRow = UpgradeCardSnapshot & Readonly<{
  pile: UpgradePile
  player_id: string | null
}>

type StoredCardRow = Readonly<{
  card_id: string
  player_id: string
  instruction: Instruction
  pile: Pile
}>

type SeatRow = Readonly<{
  left_at: number | null
}>

function createStorage(database: DatabaseSync): GameRepository {
  const saveGameQuery = database.prepare(`
    INSERT INTO game (id, name, map_id, status, created_at, updated_at, round_count, replace_unsold)
    VALUES ($gameId, $name, $mapId, $status, $now, $now, $roundCount, $replaceUnsold)
    ON CONFLICT (id) DO UPDATE SET
      updated_at = excluded.updated_at,
      round_count = excluded.round_count,
      replace_unsold = excluded.replace_unsold
  `)
  const saveOutcomeQuery = database.prepare(`
    UPDATE game
    SET status = $status, winner_player_id = $winnerPlayerId, finished_at = $now, updated_at = $now
    WHERE id = $gameId
  `)
  const saveSeatQuery = database.prepare(`
    INSERT INTO seat (
      player_id, game_id, user_id, username, color_hex, robot_design_id,
      position_x, position_y, orientation, last_checkpoint, energy
    ) VALUES (
      $playerId, $gameId, $userId, $username, $colorHex, $robotDesignId,
      $positionX, $positionY, $orientation, $lastCheckpoint, $energy
    )
    ON CONFLICT (player_id) DO UPDATE SET
      position_x = excluded.position_x,
      position_y = excluded.position_y,
      orientation = excluded.orientation,
      last_checkpoint = excluded.last_checkpoint,
      energy = excluded.energy
  `)
  const markPlayerLeftQuery = database.prepare(`
    UPDATE seat SET left_at = $now WHERE game_id = $gameId AND player_id = $playerId
  `)
  const storedGameQuery = database.prepare(`
    SELECT id, name, map_id, status, round_count, replace_unsold FROM game WHERE id = $gameId
  `)
  const storedSeatsQuery = database.prepare(`
    SELECT player_id, user_id, username, color_hex, robot_design_id,
      position_x, position_y, orientation, last_checkpoint, energy
    FROM seat WHERE game_id = $gameId AND left_at IS NULL ORDER BY username
  `)
  const storedEnergyCubesQuery = database.prepare(`
    SELECT x, y FROM energy_cube WHERE game_id = $gameId ORDER BY y, x
  `)
  const deleteEnergyCubesQuery = database.prepare('DELETE FROM energy_cube WHERE game_id = $gameId')
  const saveEnergyCubeQuery = database.prepare(`
    INSERT INTO energy_cube (game_id, x, y) VALUES ($gameId, $x, $y)
  `)
  const storedUpgradesQuery = database.prepare(`
    SELECT card_id AS id, upgrade, pile, player_id FROM upgrade_card
    WHERE game_id = $gameId ORDER BY position
  `)
  const deleteOwnedUpgradesQuery = database.prepare('DELETE FROM upgrade_card WHERE game_id = $gameId AND player_id = $playerId')
  const deleteUpgradesQuery = database.prepare('DELETE FROM upgrade_card WHERE game_id = $gameId')
  const saveUpgradeQuery = database.prepare(`
    INSERT INTO upgrade_card (game_id, card_id, upgrade, pile, player_id, position)
    VALUES ($gameId, $cardId, $upgrade, $pile, $playerId, $position)
  `)
  const storedCardsQuery = database.prepare(`
    SELECT c.card_id, c.player_id, c.instruction, c.pile
    FROM card c JOIN seat s ON s.player_id = c.player_id
    WHERE s.game_id = $gameId AND s.left_at IS NULL
  `)
  const seatQuery = database.prepare(`
    SELECT left_at FROM seat WHERE game_id = $gameId AND user_id = $userId
  `)
  const deleteCardsQuery = database.prepare('DELETE FROM card WHERE player_id = $playerId')
  const saveCardQuery = database.prepare(`
    INSERT INTO card (card_id, player_id, instruction, pile)
    VALUES ($cardId, $playerId, $instruction, $pile)
  `)

  function inTransaction(write: () => void): void {
    database.exec('BEGIN')
    try {
      write()
      database.exec('COMMIT')
    } catch (error) {
      database.exec('ROLLBACK')
      throw error
    }
  }

  function saveOutcome(gameId: GameId, status: GameStatus, winnerPlayerId: PlayerId | null): void {
    saveOutcomeQuery.run({ gameId, status, winnerPlayerId, now: Date.now() })
  }

  function saveState({ id, name, mapId, completedRounds, seats, energyCubes, upgradeShop }: StoredGame): void {
    const now = Date.now()
    saveGameQuery.run({
      gameId: id, name, mapId, now, roundCount: completedRounds, status: IN_PROGRESS,
      replaceUnsold: Number(upgradeShop.replaceUnsold),
    })
    function saveUpgrades(pile: UpgradePile, cards: readonly UpgradeCardSnapshot[], playerId: PlayerId | null = null) {
      cards.forEach(({ id: cardId, upgrade }, position) => {
        saveUpgradeQuery.run({ gameId: id, cardId, upgrade, pile, playerId, position })
      })
    }
    deleteUpgradesQuery.run({ gameId: id })
    saveUpgrades('shop', upgradeShop.cards)
    saveUpgrades('draw', upgradeShop.drawPile)
    saveUpgrades('discard', upgradeShop.discardPile)
    deleteEnergyCubesQuery.run({ gameId: id })
    for (const { x, y } of energyCubes) saveEnergyCubeQuery.run({ gameId: id, x, y })

    for (const seat of seats) {
      const { player } = seat
      saveSeatQuery.run({
        playerId: player.playerId,
        gameId: id,
        userId: seat.userId,
        username: seat.username,
        colorHex: seat.colorHex,
        robotDesignId: seat.robotDesignId,
        positionX: player.position.x,
        positionY: player.position.y,
        orientation: player.orientation,
        lastCheckpoint: player.lastCheckpoint,
        energy: player.energy,
      })
      saveUpgrades('owned', player.upgrades, player.playerId)
      deleteCardsQuery.run({ playerId: player.playerId })
      const piles = [
        ['hand', player.hand],
        ['draw', player.deck.drawPile],
        ['discard', player.deck.discardPile],
      ] as const
      for (const [pile, cards] of piles) {
        for (const card of cards) {
          saveCardQuery.run({ cardId: card.id, playerId: player.playerId, instruction: card.instruction, pile })
        }
      }
    }
  }

  return {
    requireSeat(gameId, userId) {
      const seat = seatQuery.get({ gameId, userId }) as SeatRow | undefined
      if (seat === undefined) return err('NOT_A_MEMBER')
      return seat.left_at === null ? ok(undefined) : err('NO_LONGER_A_MEMBER')
    },

    loadGame(gameId) {
      const game = storedGameQuery.get({ gameId }) as StoredGameRow | undefined
      if (game === undefined) return err('GAME_NOT_FOUND')
      if (game.status !== IN_PROGRESS) return err('GAME_ENDED')
      const upgrades = storedUpgradesQuery.all({ gameId }) as StoredUpgradeRow[]
      const upgradesInPile = (pile: UpgradePile, playerId: PlayerId | null = null) => upgrades
        .filter((card) => card.pile === pile && card.player_id === playerId)
        .map(({ id, upgrade }) => ({ id, upgrade }))
      const cards = storedCardsQuery.all({ gameId }) as StoredCardRow[]
      const cardsInPile = (playerId: string, pile: Pile) => cards
        .filter((card) => card.player_id === playerId && card.pile === pile)
        .map((card) => ({ id: card.card_id, instruction: card.instruction }))

      return ok({
        id: game.id,
        name: game.name,
        mapId: game.map_id,
        completedRounds: game.round_count,
        upgradeShop: game.replace_unsold === null ? UpgradeShop.withFullDeck().snapshot : {
          replaceUnsold: Boolean(game.replace_unsold),
          cards: upgradesInPile('shop'),
          drawPile: upgradesInPile('draw'),
          discardPile: upgradesInPile('discard'),
        },
        seats: (storedSeatsQuery.all({ gameId }) as StoredSeatRow[]).map((seat) => ({
          userId: seat.user_id,
          username: seat.username,
          colorHex: seat.color_hex,
          robotDesignId: seat.robot_design_id,
          player: {
            playerId: seat.player_id,
            position: { x: seat.position_x, y: seat.position_y },
            orientation: seat.orientation,
            lastCheckpoint: seat.last_checkpoint,
            energy: seat.energy,
            upgrades: upgradesInPile('owned', seat.player_id),
            hand: cardsInPile(seat.player_id, 'hand'),
            deck: {
              drawPile: cardsInPile(seat.player_id, 'draw'),
              discardPile: cardsInPile(seat.player_id, 'discard'),
            },
          },
        })),
        energyCubes: (storedEnergyCubesQuery.all({ gameId }) as StoredEnergyCubeRow[]).map(({ x, y }) => ({ x, y })),
      })
    },

    saveRound(game) {
      inTransaction(() => saveState(game))
    },

    saveFinished(game, winnerPlayerId) {
      inTransaction(() => {
        saveState(game)
        saveOutcome(game.id, 'finished', winnerPlayerId)
      })
    },

    saveAbandoned(gameId) {
      saveOutcome(gameId, 'abandoned', null)
    },

    saveAborted(gameId) {
      saveOutcome(gameId, 'aborted', null)
    },

    markPlayerLeft(gameId, playerId) {
      inTransaction(() => {
        markPlayerLeftQuery.run({ gameId, playerId, now: Date.now() })
        deleteOwnedUpgradesQuery.run({ gameId, playerId })
        deleteCardsQuery.run({ playerId })
      })
    },
  }
}

const ENDINGS: Readonly<Record<GameStatus, GameEnding | null>> = {
  in_progress: null,
  finished: 'FINISHED',
  abandoned: 'ABANDONED',
  aborted: 'ABORTED',
}

function endingOf(status: GameStatus): GameEnding {
  const ending = ENDINGS[status]
  if (ending === null) throw new Error(`Cannot report ${status} as an ending`)
  return ending
}

type ResumableRow = Readonly<{
  id: string
  name: string
  map_id: string
  round_count: number
  updated_at: number
  player_count: number
}>

type PastRow = Readonly<{
  id: string
  name: string
  map_id: string
  round_count: number
  finished_at: number
  status: GameStatus
  winner_player_id: string | null
  my_player_id: string
  winner_username: string | null
}>

type RosterRow = Readonly<{
  username: string
  robot_design_id: string
  color_hex: string
  last_checkpoint: number
  left_at: number | null
  is_winner: number | null
}>

function createLibrary(database: DatabaseSync): GameLibrary {
  const resumableQuery = database.prepare(`
    SELECT g.id, g.name, g.map_id, g.round_count, g.updated_at,
      (SELECT COUNT(*) FROM seat held WHERE held.game_id = g.id AND held.left_at IS NULL) AS player_count
    FROM seat s
    JOIN game g ON g.id = s.game_id
    WHERE s.user_id = $userId AND s.left_at IS NULL AND g.status = $status
    ORDER BY g.updated_at DESC
  `)
  const pastQuery = database.prepare(`
    SELECT g.id, g.name, g.map_id, g.round_count,
      g.finished_at, g.status, g.winner_player_id,
      s.player_id AS my_player_id, w.username AS winner_username
    FROM seat s
    JOIN game g ON g.id = s.game_id
    LEFT JOIN seat w ON w.player_id = g.winner_player_id
    WHERE s.user_id = $userId AND g.status <> $status
      AND ($gameId IS NULL OR g.id = $gameId)
    ORDER BY g.finished_at DESC
  `)
  const rosterQuery = database.prepare(`
    SELECT s.username, s.robot_design_id, s.color_hex, s.last_checkpoint, s.left_at,
      s.player_id = g.winner_player_id AS is_winner
    FROM seat s
    JOIN game g ON g.id = s.game_id
    WHERE s.game_id = $gameId
    ORDER BY s.username
  `)

  function selectPastGames(userId: string, gameId: GameId | null): PastGame[] {
    return (pastQuery.all({ userId, gameId, status: IN_PROGRESS }) as PastRow[]).map((row) => ({
      gameId: row.id,
      name: row.name,
      mapId: row.map_id,
      roundCount: row.round_count,
      endedAt: row.finished_at,
      ending: endingOf(row.status),
      won: row.winner_player_id === row.my_player_id,
      winnerUsername: row.winner_username,
    }))
  }

  function selectRoster(gameId: GameId): PastGamePlayer[] {
    return (rosterQuery.all({ gameId }) as RosterRow[]).map((seat) => ({
      username: seat.username,
      robotDesignId: seat.robot_design_id,
      colorHex: seat.color_hex,
      lastCheckpoint: seat.last_checkpoint,
      left: seat.left_at !== null,
      winner: seat.is_winner === 1,
    }))
  }

  return {
    loadResumableGames(userId) {
      return (resumableQuery.all({ userId, status: IN_PROGRESS }) as ResumableRow[]).map((row) => ({
        gameId: row.id,
        name: row.name,
        mapId: row.map_id,
        roundCount: row.round_count,
        lastPlayedAt: row.updated_at,
        playerCount: row.player_count,
      }))
    },

    loadPastGames(userId) {
      return selectPastGames(userId, null)
    },

    loadPastGameDetail(userId, gameId) {
      const [game] = selectPastGames(userId, gameId)
      if (game === undefined) return undefined
      return { game, players: selectRoster(gameId) }
    },
  }
}

export function createGameRepository(database: DatabaseSync): GameRepository & GameLibrary {
  return { ...createStorage(database), ...createLibrary(database) }
}
