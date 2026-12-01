import { effects, type Instruction, type ResolvedInstruction } from '@robo-rally/game-events'

const sandboxOptions = Object.keys(effects) as ResolvedInstruction[]
const weaselOptions = ['TURN_LEFT', 'TURN_RIGHT', 'U_TURN'] as const

export function cardAction(
  instruction: Instruction, previous: ResolvedInstruction | undefined,
): ResolvedInstruction | readonly ResolvedInstruction[] | undefined {
  switch (instruction) {
    case 'AGAIN':
    case 'REPEAT_ROUTINE':
      // TODO: When damage cards exist, handle repeating a damage card by drawing from the deck.
      return previous
    case 'SPEED_ROUTINE':
      return 'MOVE_3'
    case 'SANDBOX_ROUTINE':
      return sandboxOptions
    case 'WEASEL_ROUTINE':
      return weaselOptions
    default:
      return instruction
  }
}
