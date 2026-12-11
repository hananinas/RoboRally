import type { DatabaseSync } from 'node:sqlite'
import type { RobotDesignId } from '@robo-rally/game-events'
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
  saveAborted: (gameId: GameId) => void
  markPlayerLeft: (gameId: GameId, playerId: PlayerId) => void
}>

type Pile = 'hand' | 'draw' | 'discard'

function piledCards({ hand, deck }: PlayerSnapshot): readonly (readonly [CardSnapshot, Pile])[] {
  return [
    ...hand.map((card) => [card, 'hand'] as const),
    ...deck.drawPile.map((card) => [card, 'draw'] as const),
    ...deck.discardPile.map((card) => [card, 'discard'] as const),
  ]
}

export function createGameRepository(database: DatabaseSync): GameRepository {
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

    saveAborted(gameId) {
      saveOutcomeQuery.run({ gameId, winnerPlayerId: null, status: 'aborted', now: Date.now() })
    },

    markPlayerLeft(gameId, playerId) {
      inTransaction(() => {
        markPlayerLeftQuery.run({ gameId, playerId, now: Date.now() })
        deleteCardsQuery.run({ playerId })
      })
    },
  }
}
