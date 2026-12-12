import type { Game, PlayerId } from '@/domain/game/index'
import type { GameRepository, StoredGame } from '@/infra/GameRepository'
import type { Seat } from '@/transport/socketio/gameSession/GameSession'
import { logError } from '@/logger'

export type GameRecorder = Readonly<{
  saveState: () => void
  saveFinished: (winnerPlayerId: PlayerId) => void
  saveAborted: () => void
  markPlayerLeft: (playerId: PlayerId) => void
}>

export type GameRecorderDeps = Readonly<{
  gameRepository: GameRepository
  game: Game
  mapId: string
  seats: () => Iterable<Seat>
}>

export function createGameRecorder({ gameRepository, game, mapId, seats }: GameRecorderDeps): GameRecorder {
  function storedGame(): StoredGame {
    const snapshot = game.snapshot
    const stateByPlayerId = new Map(snapshot.players.map((state) => [state.playerId, state]))
    return {
      id: game.id,
      name: game.name,
      mapId,
      completedRounds: snapshot.completedRounds,
      seats: [...seats()].map(({ user, player, colorHex, robotDesignId }) => {
        const state = stateByPlayerId.get(player.id)
        if (state === undefined) throw new Error(`The game holds no state for player ${player.id}`)
        return { userId: user.userId, username: user.username, colorHex, robotDesignId, player: state }
      }),
    }
  }

  function write(operation: string, save: () => void): void {
    try {
      save()
    } catch (error) {
      logError('Failed to record game state', error, { gameId: game.id, source: 'gameRecorder', operation })
    }
  }

  return {
    saveState() {
      // The last player leaving concludes a round with nobody left. Storing that
      // would overwrite the last state in which players stood somewhere, and no
      // reader benefits from an empty board the status column already implies.
      if (game.players.length === 0) return
      write('saveState', () => gameRepository.saveRound(storedGame()))
    },

    saveFinished(winnerPlayerId) {
      write('saveFinished', () => gameRepository.saveFinished(storedGame(), winnerPlayerId))
    },

    saveAborted() {
      // A declared win is the game's outcome, and the winner leaving afterwards
      // is how a finished game normally empties. Recording an abort here would
      // replace the stored winner with nothing.
      if (game.winner !== undefined) return
      write('saveAborted', () => gameRepository.saveAborted(game.id))
    },

    markPlayerLeft(playerId) {
      write('markPlayerLeft', () => gameRepository.markPlayerLeft(game.id, playerId))
    },
  }
}
