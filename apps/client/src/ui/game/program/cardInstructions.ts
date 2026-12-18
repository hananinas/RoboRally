/*
 * Authors:
 * Abid - s252729
 * Nathan Dane - s244832
 * Charlie Goddard - s245415
 * Bence Gattyan - s204773
 */

import type { Instruction } from '@robo-rally/game-events'

import backDown from './svg/back-down.svg'
import arrowLeft from './svg/arrow-left.svg'
import arrowRight from './svg/arrow-right.svg'
import arrowUp1 from './svg/arrow-up-1.svg'
import arrowUp2 from './svg/arrow-up-2.svg'
import arrowUp3 from './svg/arrow-up-3.svg'
import repeat from './svg/repeat.svg'
import uTurn from './svg/u-turn.svg'
import powerUp from './svg/power-up.svg'
import sandboxRoutine from './svg/sandbox-routine.svg'
import weaselRoutine from './svg/weasel-routine.svg'
import spam from './svg/damage-spam.svg'
import trojanHorse from './svg/damage-trojan-horse.svg'
import worm from './svg/damage-worm.svg'
import virus from './svg/damage-virus.svg'

type CardPresentation = { label: string; icon: string } & (
  { kind?: 'routine'; description?: never } |
  { kind: 'damage'; description: string }
)

export const cardPresentation: Record<Instruction, CardPresentation> = {
  MOVE_1: { label: 'Move 1', icon: arrowUp1 },
  MOVE_2: { label: 'Move 2', icon: arrowUp2 },
  MOVE_3: { label: 'Move 3', icon: arrowUp3 },
  BACK_UP: { label: 'Back Up', icon: backDown },
  TURN_LEFT: { label: 'Turn Left', icon: arrowLeft },
  TURN_RIGHT: { label: 'Turn Right', icon: arrowRight },
  U_TURN: { label: 'U-Turn', icon: uTurn },
  POWER_UP: { label: 'Power Up', icon: powerUp },
  AGAIN: { label: 'Again', icon: repeat },
  SANDBOX_ROUTINE: { label: 'Sandbox Routine', kind: 'routine', icon: sandboxRoutine },
  WEASEL_ROUTINE: { label: 'Weasel Routine', kind: 'routine', icon: weaselRoutine },
  ENERGY_ROUTINE: { label: 'Energy Routine', kind: 'routine', icon: powerUp },
  SPEED_ROUTINE: { label: 'Speed Routine', kind: 'routine', icon: arrowUp3 },
  REPEAT_ROUTINE: { label: 'Repeat Routine', kind: 'routine', icon: repeat },
  SPAM: { label: 'SPAM', kind: 'damage', icon: spam, description: 'Draw a replacement command for this register.' },
  TROJAN_HORSE: { label: 'Trojan Horse', kind: 'damage', icon: trojanHorse, description: 'Take two SPAM cards, then draw a replacement command.' },
  WORM: { label: 'Worm', kind: 'damage', icon: worm, description: 'Reboot and cancel your remaining registers.' },
  VIRUS: { label: 'Virus', kind: 'damage', icon: virus, description: 'Give robots up to six spaces away a Virus card, then draw a replacement command.' },
}
