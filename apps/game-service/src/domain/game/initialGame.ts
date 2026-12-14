import { randomUUID } from 'node:crypto'
import type { Board } from '@/domain/game/board/Board'
import { Deck, HAND_SIZE } from '@/domain/game/Deck'
import { DECK_INSTRUCTIONS } from '@/domain/game/deckComposition'
import { cardSnapshot, type GameSnapshot } from '@/domain/game/GameSnapshot'

export function initialGame(board: Board, playerCount: number): GameSnapshot {
  if (playerCount > board.startTiles.length) {
    throw new RangeError('The board holds fewer start tiles than players')
  }
  return {
    completedRounds: 0,
    players: board.startTiles.slice(0, playerCount).map((position) => {
      const deck = Deck.fromTemplate(DECK_INSTRUCTIONS)
      const hand = deck.draw(HAND_SIZE)
      return {
        playerId: randomUUID(),
        position: { x: position.x, y: position.y },
        orientation: 'NORTH',
        lastCheckpoint: 0,
        hand: hand.map(cardSnapshot),
        deck: deck.snapshot,
      }
    }),
  }
}
