import { UpgradeShop } from '@/domain/game/UpgradeShop'
import type { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createGameRepository, type GameLibrary, type GameRepository, type StoredGame, type StoredSeat } from '@/infra/GameRepository'
import { EMPTY_MAP_ID, TEST_MAP_ID } from '../fixtures/boardLayouts.ts'
import { createMigratedDatabase } from '../migratedDatabaseHelper.ts'

const ME = 'user-me'
const OTHER = 'user-other'

function seatFor(playerId: string, userId: string, username: string): StoredSeat {
  return {
    userId,
    username,
    colorHex: userId === ME ? '#e55f5f' : '#4d8deb',
    robotDesignId: 'tank',
    player: {
      playerId,
      position: { x: 1, y: 2 },
      orientation: 'NORTH',
      lastCheckpoint: userId === ME ? 3 : 1,
      upgrades: [],
      energy: 5,
      hand: [{ id: `hand-${playerId}`, instruction: 'MOVE_1' }],
      deck: { drawPile: [], discardPile: [] },
    },
  }
}

function gameOf(id: string, name: string, mapId: string, seats: readonly StoredSeat[]): StoredGame {
  return { id, name, mapId, completedRounds: 7, seats, upgradeShop: UpgradeShop.withFullDeck().snapshot, energyCubes: [] }
}

describe('GameLibrary', () => {
  let database: DatabaseSync
  let closeDatabase: () => void
  let repository: GameRepository & GameLibrary

  beforeEach(() => {
    ({ database, close: closeDatabase } = createMigratedDatabase())
    repository = createGameRepository(database)
  })

  afterEach(() => closeDatabase())

  function playedAt(gameId: string, updatedAt: number) {
    database.prepare('UPDATE game SET updated_at = ? WHERE id = ?').run(updatedAt, gameId)
  }

  function endedAt(gameId: string, finishedAt: number) {
    database.prepare('UPDATE game SET finished_at = ? WHERE id = ?').run(finishedAt, gameId)
  }

  function myGame(id: string, name = 'Friday night', mapId = TEST_MAP_ID): StoredGame {
    return gameOf(id, name, mapId, [
      seatFor(`${id}-me`, ME, 'Malte'),
      seatFor(`${id}-other`, OTHER, 'Dane'),
    ])
  }

  describe('loadResumableGames', () => {
    it('lists the unfinished games the user still holds a seat in, most recently played first', () => {
      repository.saveRound(myGame('older'))
      repository.saveRound(myGame('newer', 'Tuesday chaos', EMPTY_MAP_ID))
      playedAt('older', 1_000)
      playedAt('newer', 2_000)

      expect(repository.loadResumableGames(ME)).toEqual([
        {
          gameId: 'newer', name: 'Tuesday chaos', mapId: EMPTY_MAP_ID,
          roundCount: 7, lastPlayedAt: 2_000, playerCount: 2,
        },
        {
          gameId: 'older', name: 'Friday night', mapId: TEST_MAP_ID,
          roundCount: 7, lastPlayedAt: 1_000, playerCount: 2,
        },
      ])
    })

    it('counts only the seats still held', () => {
      repository.saveRound(myGame('game-1'))

      repository.markPlayerLeft('game-1', 'game-1-other')

      expect(repository.loadResumableGames(ME)).toMatchObject([{ gameId: 'game-1', playerCount: 1 }])
    })

    it('drops a game once the user leaves it or it ends', () => {
      repository.saveRound(myGame('left'))
      repository.saveRound(myGame('finished'))
      repository.saveRound(myGame('aborted'))

      repository.markPlayerLeft('left', 'left-me')
      repository.saveFinished(myGame('finished'), 'finished-me')
      repository.saveAborted('aborted')

      expect(repository.loadResumableGames(ME)).toEqual([])
    })

    it('ignores a game the user never sat in', () => {
      repository.saveRound(gameOf('theirs', 'Theirs', TEST_MAP_ID, [seatFor('theirs-other', OTHER, 'Dane')]))

      expect(repository.loadResumableGames(ME)).toEqual([])
    })
  })

  describe('loadPastGames', () => {
    it('reports a win with the winner, most recently ended first', () => {
      repository.saveRound(myGame('won'))
      repository.saveFinished(myGame('won'), 'won-me')
      endedAt('won', 5_000)

      expect(repository.loadPastGames(ME)).toEqual([{
        gameId: 'won', name: 'Friday night', mapId: TEST_MAP_ID,
        roundCount: 7, endedAt: 5_000, ending: 'FINISHED', won: true, winnerUsername: 'Malte',
      }])
    })

    it('reports someone else winning', () => {
      repository.saveRound(myGame('lost'))
      repository.saveFinished(myGame('lost'), 'lost-other')

      expect(repository.loadPastGames(ME)).toMatchObject([
        { gameId: 'lost', ending: 'FINISHED', won: false, winnerUsername: 'Dane' },
      ])
    })

    it('tells an abandoned game apart from a failed one', () => {
      repository.saveRound(myGame('left'))
      repository.saveRound(myGame('broke'))

      repository.saveAbandoned('left')
      repository.saveAborted('broke')

      expect(repository.loadPastGames(ME).map((game) => [game.gameId, game.ending])).toEqual(
        expect.arrayContaining([['left', 'ABANDONED'], ['broke', 'ABORTED']]),
      )
    })

    it('reports an abort as ended with nobody winning', () => {
      repository.saveRound(myGame('gone'))
      repository.saveAborted('gone')

      expect(repository.loadPastGames(ME)).toMatchObject([
        { gameId: 'gone', ending: 'ABORTED', won: false, winnerUsername: null },
      ])
    })

    it('keeps a game the user left before it ended, and omits one still in progress', () => {
      repository.saveRound(myGame('running'))
      repository.saveRound(myGame('ended'))

      repository.markPlayerLeft('running', 'running-me')
      repository.markPlayerLeft('ended', 'ended-me')
      repository.saveAborted('ended')

      expect(repository.loadPastGames(ME).map((game) => game.gameId)).toEqual(['ended'])
    })
  })

  describe('loadPastGameDetail', () => {
    it('carries the roster as it last stood, by username, marking the winner and the departed', () => {
      repository.saveRound(myGame('game-1'))
      repository.markPlayerLeft('game-1', 'game-1-other')
      repository.saveFinished(myGame('game-1'), 'game-1-me')

      const detail = repository.loadPastGameDetail(ME, 'game-1')

      expect(detail?.game).toMatchObject({ gameId: 'game-1', won: true, winnerUsername: 'Malte' })
      expect(detail?.players).toEqual([
        {
          username: 'Dane', robotDesignId: 'tank', colorHex: '#4d8deb',
          lastCheckpoint: 1, left: true, winner: false,
        },
        {
          username: 'Malte', robotDesignId: 'tank', colorHex: '#e55f5f',
          lastCheckpoint: 3, left: false, winner: true,
        },
      ])
    })

    it('marks nobody the winner of an aborted game', () => {
      repository.saveRound(myGame('gone'))
      repository.saveAborted('gone')

      expect(repository.loadPastGameDetail(ME, 'gone')?.players.every((player) => !player.winner)).toBe(true)
    })

    it('answers nothing for a game that is unknown, still running, or never the user’s', () => {
      repository.saveRound(myGame('running'))
      repository.saveRound(gameOf('theirs', 'Theirs', TEST_MAP_ID, [seatFor('theirs-other', OTHER, 'Dane')]))
      repository.saveAborted('theirs')

      expect(repository.loadPastGameDetail(ME, 'running')).toBeUndefined()
      expect(repository.loadPastGameDetail(ME, 'theirs')).toBeUndefined()
      expect(repository.loadPastGameDetail(ME, 'no-such-game')).toBeUndefined()
    })
  })
})
