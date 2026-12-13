import { describe, expect, it } from 'vitest'
import { Card, Deck, Direction, EmptyTile, createBoard, createGame, type Player } from '@/domain/game/index'
import { TEST_MAP_ID, TEST_MAP_LAYOUT } from '../../../fixtures/boardLayouts.ts'
import { createGameRecorder } from '@/transport/socketio/gameSession/gameRecorder'
import type { Seat } from '@/transport/socketio/gameSession/GameSession'
import { Integer } from '@/numbers'
import { resolveRobotAction } from '../../../activationTestHelper.ts'
import { addTestPlayer, createTestBoard, createTestGame, createTestPlacement, instructionsOf } from '../../../fixtures.ts'
import { createFakeGameRepository } from '../../../repositoryTestHelper.ts'

const GAME_NAME = 'Friday night'
const MAP_ID = TEST_MAP_ID

function seatFor(player: Player, username: string): Seat {
  return {
    user: { userId: `user-${username}`, username },
    player,
    colorHex: '#e55f5f',
    robotDesignId: 'tank',
    connectionId: `connection-${username}`,
  }
}

function createRecorder() {
  const game = createGame(createBoard(TEST_MAP_LAYOUT), GAME_NAME)
  const players = [addTestPlayer(game), addTestPlayer(game)]
  const seats = players.map((player, index) => seatFor(player, ['red', 'blue'][index]))
  const repository = createFakeGameRepository()
  const recorder = createGameRecorder({ gameRepository: repository, game, mapId: MAP_ID, seats: () => seats })
  return { game, players, repository, recorder }
}

// A one-checkpoint board a single MOVE_1 wins, so the game reaches 'finished'.
function createRecorderForWonGame() {
  const board = createTestBoard([
    [new EmptyTile(), new EmptyTile([], 1), new EmptyTile()],
  ], { x: Integer(2), y: Integer(0), angle: Math.PI / 2 }, { x: Integer(0), y: Integer(0) })
  const cards = Array.from({ length: 5 }, (_, index) => new Card(`card-${index}`, 'MOVE_1'))
  const placement = createTestPlacement({ x: Integer(0), y: Integer(0) }, { direction: Direction.EAST, deck: new Deck(cards) })
  const { player } = placement
  const game = createTestGame({ board, players: [placement], deck: instructionsOf(cards), name: GAME_NAME })
  game.submitProgram(player.id, cards.map((card) => card.id))
  resolveRobotAction(game)
  const repository = createFakeGameRepository()
  const seats = [seatFor(player, 'red')]
  return { game, player, repository, recorder: createGameRecorder({ gameRepository: repository, game, mapId: MAP_ID, seats: () => seats }) }
}

describe('gameRecorder', () => {
  it('pairs every seat with the state of the player it holds', () => {
    const { game, players, repository, recorder } = createRecorder()
    const snapshot = game.snapshot
    const stateByPlayerId = new Map(snapshot.players.map((state) => [state.playerId, state]))

    recorder.saveState()

    expect(repository.saveRound).toHaveBeenCalledTimes(1)
    expect(repository.saveRound).toHaveBeenCalledWith({
      id: game.id,
      name: GAME_NAME,
      mapId: MAP_ID,
      completedRounds: snapshot.completedRounds,
      seats: [
        {
          userId: 'user-red', username: 'red', colorHex: '#e55f5f', robotDesignId: 'tank',
          player: stateByPlayerId.get(players[0].id),
        },
        {
          userId: 'user-blue', username: 'blue', colorHex: '#e55f5f', robotDesignId: 'tank',
          player: stateByPlayerId.get(players[1].id),
        },
      ],
    })
  })

  it('writes nothing when a seat outlives the player it holds', () => {
    const { game, players, repository, recorder } = createRecorder()

    game.removePlayer(players[1].id)
    recorder.saveState()

    expect(repository.saveRound).not.toHaveBeenCalled()
  })

  it('keeps the last state with players when the roster empties', () => {
    const { game, players, repository, recorder } = createRecorder()

    for (const player of players) game.removePlayer(player.id)
    recorder.saveState()

    expect(repository.saveRound).not.toHaveBeenCalled()
  })

  it('records the winner with the final state', () => {
    const { game, players, repository, recorder } = createRecorder()

    recorder.saveFinished(players[0].id)

    expect(repository.saveFinished).toHaveBeenCalledWith(
      expect.objectContaining({ id: game.id, name: GAME_NAME, mapId: MAP_ID }), players[0].id,
    )
  })

  it('records an abort without touching the stored state', () => {
    const { game, repository, recorder } = createRecorder()
    game.abort()._unsafeUnwrap()

    recorder.saveAborted()

    expect(repository.saveAborted).toHaveBeenCalledWith(game.id)
    expect(repository.saveRound).not.toHaveBeenCalled()
  })

  it('records nothing for a game that has not actually ended', () => {
    const { repository, recorder } = createRecorder()

    recorder.saveAborted()
    recorder.saveAbandoned()

    expect(repository.saveAborted).not.toHaveBeenCalled()
    expect(repository.saveAbandoned).not.toHaveBeenCalled()
  })

  it('records an abandonment once the last player leaves', () => {
    const { game, players, repository, recorder } = createRecorder()

    for (const player of players) game.removePlayer(player.id)
    recorder.saveAbandoned()

    expect(game.abandoned).toBe(true)
    expect(repository.saveAbandoned).toHaveBeenCalledWith(game.id)
    expect(repository.saveAborted).not.toHaveBeenCalled()
  })

  it('never abandons a game that was already won', () => {
    const { game, player, repository, recorder } = createRecorderForWonGame()

    game.removePlayer(player.id)
    recorder.saveAbandoned()

    expect(game.winner).toBe(player.id)
    expect(repository.saveAbandoned).not.toHaveBeenCalled()
  })

  it('stores a won game while the winning program still sits in the registers', () => {
    const { game, player, repository, recorder } = createRecorderForWonGame()
    expect(game.winner).toBe(player.id)
    expect(player.registers.slots.some((card) => card !== null)).toBe(true)

    recorder.saveFinished(player.id)

    expect(repository.saveFinished).toHaveBeenCalledWith(expect.objectContaining({ id: game.id }), player.id)
  })

  it('never aborts a game that was already won', () => {
    const { game, player, repository, recorder } = createRecorderForWonGame()
    expect(game.winner).toBe(player.id)

    // The winner leaving is what empties the last seat after a win.
    game.removePlayer(player.id)
    recorder.saveAborted()

    expect(repository.saveAborted).not.toHaveBeenCalled()
  })

  it('records a departure against the game', () => {
    const { game, players, repository, recorder } = createRecorder()

    recorder.markPlayerLeft(players[1].id)

    expect(repository.markPlayerLeft).toHaveBeenCalledWith(game.id, players[1].id)
  })

  it('never lets a storage failure reach the caller', () => {
    const { repository, recorder } = createRecorder()
    repository.saveRound.mockImplementation(() => {
      throw new Error('database is locked')
    })

    expect(() => recorder.saveState()).not.toThrow()
  })
})
