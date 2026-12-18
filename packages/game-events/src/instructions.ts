/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 * Nathan Dane - s244832
 * Malte Janssen - s254294
 * Pratha - s261483
 * Hanan Choudhary Hadayat- s253866
 * Eirik Sigurstein - s242338
 * Charlie Goddard - s245415
 */

// Shared for execution/playback consistency; move effects to the server when they depend on game state.
export const effects = {
  MOVE_1: { kind: 'move', steps: 1 },
  MOVE_2: { kind: 'move', steps: 2 },
  MOVE_3: { kind: 'move', steps: 3 },
  BACK_UP: { kind: 'move', steps: -1 },
  TURN_LEFT: { kind: 'turn', quarterTurns: 1 },
  TURN_RIGHT: { kind: 'turn', quarterTurns: 3 },
  U_TURN: { kind: 'turn', quarterTurns: 2 },
} as const

// What a register actually did. POWER_UP gains one energy cube instead of moving the robot.
export type ResolvedInstruction = keyof typeof effects | 'POWER_UP'

export const damageInstructions = ['SPAM', 'TROJAN_HORSE', 'WORM', 'VIRUS'] as const
export type DamageInstruction = (typeof damageInstructions)[number]

export const routines = ['SANDBOX_ROUTINE', 'WEASEL_ROUTINE', 'ENERGY_ROUTINE', 'SPEED_ROUTINE', 'REPEAT_ROUTINE'] as const
export type Routine = (typeof routines)[number]

// What a card says, before the server resolves its effect.
export type Instruction = ResolvedInstruction | DamageInstruction | 'AGAIN' | Routine

export function isDamageInstruction(instruction: Instruction | undefined): instruction is DamageInstruction {
  return damageInstructions.some((damage) => damage === instruction)
}
