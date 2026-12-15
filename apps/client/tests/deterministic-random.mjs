import { Deck } from '../../game-service/dist/domain/game/Deck.js'

// Repeatable card draws for e2e tests.
Math.random = () => 0.55

// Preserve the original deck composition for deterministic tests: the routines
// and Power Up came later, and would change which cards each hand draws.
const originalFromTemplate = Deck.fromTemplate.bind(Deck)

Deck.fromTemplate = (template) => {
  return originalFromTemplate(template.filter((instruction) =>
    !instruction.endsWith('_ROUTINE') && instruction !== 'POWER_UP'))
}
