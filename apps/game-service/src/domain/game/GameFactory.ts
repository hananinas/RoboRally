import type { Board } from '@/domain/game/board/Board'
import { DECK_INSTRUCTIONS } from '@/domain/game/deckComposition'
import { Game } from '@/domain/game/Game'

export function createGame(board: Board, name: string): Game {
  return new Game({
    board,
    players: [],
    deck: DECK_INSTRUCTIONS,
    name,
  })
}
