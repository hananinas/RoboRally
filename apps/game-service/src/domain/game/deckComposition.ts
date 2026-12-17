/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 * Nathan Dane - s244832
 * Malte Janssen - s254294
 * Pratha - s261483
 * Hanan Choudhary Hadayat- s253866
 * Eirik Sigurstein - s242338
 */

import type { Instruction } from '@robo-rally/game-events'

// Programming cards in each player's private deck (RoboRally 2017).
const DECK_COMPOSITION: readonly (readonly [Instruction, number])[] = [
  ['MOVE_1', 4],
  ['MOVE_2', 3],
  ['MOVE_3', 1],
  ['BACK_UP', 1],
  ['TURN_RIGHT', 4],
  ['TURN_LEFT', 4],
  ['U_TURN', 1],
  ['AGAIN', 1],
  ['POWER_UP', 1],
  // Routines are available in the starting deck until upgrades are implemented.
  ['SANDBOX_ROUTINE', 1],
  ['WEASEL_ROUTINE', 1],
  ['SPEED_ROUTINE', 1],
  ['REPEAT_ROUTINE', 1],
]

export const DECK_INSTRUCTIONS: readonly Instruction[] = Object.freeze(
  DECK_COMPOSITION.flatMap(([instruction, count]) => Array.from({ length: count }, () => instruction)),
)
