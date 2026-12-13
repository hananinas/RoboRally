import type { DatabaseSync } from 'node:sqlite'
import type {
  GameEnding, PastGame, PastGameDetail, PastGamePlayer, ResumableGame, RobotDesignId,
} from '@robo-rally/game-events'
import type { CardSnapshot, GameId, PlayerId, PlayerSnapshot } from '@/domain/game/index'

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
}>

export type GameRepository = Readonly<{
  saveRound: (game: StoredGame) => void
  saveFinished: (game: StoredGame, winnerPlayerId: PlayerId) => void
  saveAbandoned: (gameId: GameId) => void
  saveAborted: (gameId: GameId) => void
  markPlayerLeft: (gameId: GameId, playerId: PlayerId) => void
}>

export type GameLibrary = Readonly<{
  loadResumableGames: (userId: string) => readonly ResumableGame[]
  loadPastGames: (userId: string) => readonly PastGame[]
  loadPastGameDetail: (userId: string, gameId: GameId) => PastGameDetail | undefined
}>

type Pile = 'hand' | 'draw' | 'discard'

const ENDINGS: Readonly<Record<string, GameEnding>> = {
  finished: 'FINISHED',
  abandoned: 'ABANDONED',
  aborted: 'ABORTED',
}

function endingOf(status: string): GameEnding {
  const ending = ENDINGS[status]
  if (ending === undefined) throw new Error(`Cannot report ${status} as an ending`)
  return ending
}

type ResumableRow = Readonly<{
  id: string
  name: string
  map_id: string
  map_name: string
  round_count: number
  updated_at: number
  player_count: number
}>

type PastRow = Readonly<{
  id: string
  name: string
  map_id: string
  map_name: string
  round_count: number
  finished_at: number
  status: string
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

function piledCards({ hand, deck }: PlayerSnapshot): readonly (readonly [CardSnapshot, Pile])[] {
  return [
    ...hand.map((card) => [card, 'hand'] as const),
    ...deck.drawPile.map((card) => [card, 'draw'] as const),
    ...deck.discardPile.map((card) => [card, 'discard'] as const),
  ]
}

export function createGameRepository(database: DatabaseSync): GameRepository & GameLibrary {
  const saveGameQuery = database.prepare(`
    INSERT INTO game (id, name, map_id, status, created_at, updated_at, round_count)
    VALUES ($gameId, $name, $mapId, 'in_progress', $now, $now, $roundCount)
    ON CONFLICT (id) DO UPDATE SET
      updated_at = excluded.updated_at,
      round_count = excluded.round_count
  `)
  const saveOutcomeQuery = database.prepare(`
    UPDATE game
    SET status = $status, winner_player_id = $winnerPlayerId, finished_at = $now, updated_at = $now
    WHERE id = $gameId
  `)
  const saveSeatQuery = database.prepare(`
    INSERT INTO seat (
      player_id, game_id, user_id, username, color_hex, robot_design_id,
      position_x, position_y, orientation, last_checkpoint
    ) VALUES (
      $playerId, $gameId, $userId, $username, $colorHex, $robotDesignId,
      $positionX, $positionY, $orientation, $lastCheckpoint
    )
    ON CONFLICT (player_id) DO UPDATE SET
      position_x = excluded.position_x,
      position_y = excluded.position_y,
      orientation = excluded.orientation,
      last_checkpoint = excluded.last_checkpoint
  `)
  const markPlayerLeftQuery = database.prepare(`
    UPDATE seat SET left_at = $now WHERE game_id = $gameId AND player_id = $playerId
  `)
  const resumableQuery = database.prepare(`
    SELECT g.id, g.name, g.map_id, m.name AS map_name, g.round_count, g.updated_at,
      (SELECT COUNT(*) FROM seat held WHERE held.game_id = g.id AND held.left_at IS NULL) AS player_count
    FROM seat s
    JOIN game g ON g.id = s.game_id
    JOIN map m ON m.id = g.map_id
    WHERE s.user_id = $userId AND s.left_at IS NULL AND g.status = 'in_progress'
    ORDER BY g.updated_at DESC
  `)
  const pastQuery = database.prepare(`
    SELECT g.id, g.name, g.map_id, m.name AS map_name, g.round_count,
      g.finished_at, g.status, g.winner_player_id,
      s.player_id AS my_player_id, w.username AS winner_username
    FROM seat s
    JOIN game g ON g.id = s.game_id
    JOIN map m ON m.id = g.map_id
    LEFT JOIN seat w ON w.player_id = g.winner_player_id
    WHERE s.user_id = $userId AND g.status <> 'in_progress'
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
  const deleteCardsQuery = database.prepare('DELETE FROM card WHERE player_id = $playerId')
  const saveCardQuery = database.prepare(`
    INSERT INTO card (card_id, player_id, instruction, pile)
    VALUES ($cardId, $playerId, $instruction, $pile)
  `)

  function selectPastGames(userId: string, gameId: GameId | null): PastGame[] {
    return (pastQuery.all({ userId, gameId }) as PastRow[]).map((row) => ({
      gameId: row.id,
      name: row.name,
      map: { id: row.map_id, name: row.map_name },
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

  function saveState({ id, name, mapId, completedRounds, seats }: StoredGame): void {
    const now = Date.now()
    saveGameQuery.run({ gameId: id, name, mapId, now, roundCount: completedRounds })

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
      })
      deleteCardsQuery.run({ playerId: player.playerId })
      for (const [card, pile] of piledCards(player)) {
        saveCardQuery.run({ cardId: card.id, playerId: player.playerId, instruction: card.instruction, pile })
      }
    }
  }

  return {
    saveRound(game) {
      inTransaction(() => saveState(game))
    },

    saveFinished(game, winnerPlayerId) {
      inTransaction(() => {
        saveState(game)
        saveOutcomeQuery.run({ gameId: game.id, winnerPlayerId, status: 'finished', now: Date.now() })
      })
    },

    saveAbandoned(gameId) {
      saveOutcomeQuery.run({ gameId, winnerPlayerId: null, status: 'abandoned', now: Date.now() })
    },

    saveAborted(gameId) {
      saveOutcomeQuery.run({ gameId, winnerPlayerId: null, status: 'aborted', now: Date.now() })
    },

    markPlayerLeft(gameId, playerId) {
      inTransaction(() => {
        markPlayerLeftQuery.run({ gameId, playerId, now: Date.now() })
        deleteCardsQuery.run({ playerId })
      })
    },

    loadResumableGames(userId) {
      return (resumableQuery.all({ userId }) as ResumableRow[]).map((row) => ({
        gameId: row.id,
        name: row.name,
        map: { id: row.map_id, name: row.map_name },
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
