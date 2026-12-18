/*
 * Author: Malte Janssen - s254294
 */

// The keys the game responds to, as the menu lists them.
export const KEYBINDS: readonly { keys: string; description: string }[] = [
  { keys: 'h / l', description: 'Move the highlight to the previous / next card' },
  { keys: '0 / $', description: 'Move the highlight to the first / last card' },
  { keys: '1-5', description: 'Place the highlighted card in the matching register' },
  { keys: 'd, then 1-5', description: 'Remove the card from the matching register' },
  { keys: 'dd', description: 'Clear all registers' },
  { keys: 'u', description: 'Undo the last register change' },
  { keys: 'Ctrl+R', description: 'Redo the last undone change' },
  { keys: '?', description: 'Toggle this keybinds menu' },
  { keys: ':w Enter', description: 'Submit the program, after confirming' },
]
