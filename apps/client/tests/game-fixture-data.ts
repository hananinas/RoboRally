import type {
  Card,
  DecisionGroup,
  DecisionsChanged,
  MapId,
  CardsDealt,
  DamageCountsChanged,
  SubmitDecisions,
  EnvironmentStepResolved,
  PlayerLeft,
  PlayerConnectionChanged,
  ProgramResultOutcome,
  ProgramSubmitted,
  ProgramFinalized,
  ProgrammingTimer,
  PublicGameState,
  RegistersChanged,
  RobotActionResolved,
  RebootEffect,
  SubmitProgram,
  UpdateRegisters,
} from '@robo-rally/game-events'

export const GAME_SERVICE_URL = 'http://127.0.0.1:4174'
export const GAME_ID = '11111111-1111-4111-8111-111111111111'
export const PLAYER_ID = '22222222-2222-4222-8222-222222222222'
export const ROBOT_ID = '33333333-3333-4333-8333-333333333333'
export const OTHER_PLAYER_ID = '22222222-2222-4222-8222-222222222223'
export const OTHER_ROBOT_ID = '33333333-3333-4333-8333-333333333334'

// Reboot tiles at (1,2), (9,2), (1,9) and (9,9), as indexes into the 11x11 tile list.
const REBOOT_TILE_INDEXES = [23, 31, 100, 108]

export function createPublicState(): PublicGameState {
  return {
    gameId: GAME_ID,
    serverTime: 0,
    programmingTimer: { status: 'IDLE' },
    players: [{ playerId: PLAYER_ID, lastCheckpoint: 0, energy: 0, upgrades: [], username: 'Player 1', programSubmitted: false, upgradeDone: false, connected: true, registers: [{ status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }, { status: 'EMPTY' }] }],
    phase: 'PROGRAMMING',
    paused: false,
    aborted: false,
    checkpointCount: 0,
    currentRound: 1,
    winner: null,
    upgradeShop: null,
    antenna: { x: 5, y: 0, angle: Math.PI / 2 },
    board: {
      width: 11,
      height: 11,
      tiles: Array.from({ length: 121 }, (_, index) => ({
        position: { x: index % 11, y: Math.floor(index / 11) },
        type: REBOOT_TILE_INDEXES.includes(index) ? 'REBOOT' : 'EMPTY',
      })),
    },
    robots: [{
      robotId: ROBOT_ID,
      robotDesignId: 'tank',
      colour: '#c74f4f',
      playerId: PLAYER_ID,
      position: { coordinate: { x: 5, y: 5 }, orientation: 'NORTH' },
    }, {
      robotId: OTHER_ROBOT_ID,
      robotDesignId: 'tank',
      colour: '#4D8DEB',
      playerId: OTHER_PLAYER_ID,
      position: { coordinate: { x: 7, y: 5 }, orientation: 'NORTH' },
    }],
  }
}

export const HAND_INSTRUCTIONS = [
  'MOVE_1', 'MOVE_2', 'MOVE_3', 'BACK_UP', 'TURN_LEFT',
  'TURN_RIGHT', 'U_TURN', 'MOVE_1', 'TURN_LEFT',
] as const

export const ROUND_ACTIONS: readonly RobotActionResolved[] = [
  { gameId: GAME_ID, playerId: PLAYER_ID, registerIndex: 0, pushedRobots: [], reboots: [], robotId: ROBOT_ID, instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1', position: { coordinate: { x: 5, y: 4 }, orientation: 'NORTH' } },
  { gameId: GAME_ID, playerId: PLAYER_ID, registerIndex: 1, pushedRobots: [], reboots: [], robotId: ROBOT_ID, instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1', position: { coordinate: { x: 5, y: 3 }, orientation: 'NORTH' } },
  { gameId: GAME_ID, playerId: PLAYER_ID, registerIndex: 2, pushedRobots: [], reboots: [], robotId: ROBOT_ID, instruction: 'TURN_LEFT', resolvedInstruction: 'TURN_LEFT', position: { coordinate: { x: 5, y: 3 }, orientation: 'WEST' } },
  { gameId: GAME_ID, playerId: PLAYER_ID, registerIndex: 3, pushedRobots: [], reboots: [], robotId: ROBOT_ID, instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1', position: { coordinate: { x: 4, y: 3 }, orientation: 'WEST' } },
  { gameId: GAME_ID, playerId: PLAYER_ID, registerIndex: 4, pushedRobots: [], reboots: [], robotId: ROBOT_ID, instruction: 'TURN_LEFT', resolvedInstruction: 'TURN_LEFT', position: { coordinate: { x: 4, y: 3 }, orientation: 'SOUTH' } },
]

export type FixtureControl =
  | { type: 'inject-environment'; result: EnvironmentStepResolved }
  | { type: 'player-left'; player: PlayerLeft }
  | { type: 'decision-group'; group?: DecisionGroup; completedReboot?: RebootEffect; startedAction?: DecisionsChanged['startedAction']; rejectFirstReply?: boolean; dropReply?: boolean }
  | { type: 'assembly-closed' }
  | { type: 'votes'; proposals: NonNullable<PublicGameState['proposals']> }
  | { type: 'connection-changed'; payload: PlayerConnectionChanged }
  | { type: 'registers-changed'; payload: RegistersChanged }
  | { type: 'submission'; outcome: ProgramResultOutcome; deferred: boolean }
  | { type: 'acknowledge'; outcome: ProgramResultOutcome }
  | { type: 'disconnect' }
  | { type: 'register-delivery'; mode: 'normal' | 'drop' | 'save-without-ack' }
  | { type: 'round'; actions: readonly (RobotActionResolved | EnvironmentStepResolved)[]; deferHand?: boolean }
  | { type: 'deal' }
  | { type: 'hand'; hand: CardsDealt }
  | { type: 'damage-counts'; payload: DamageCountsChanged }
  | { type: 'submitted'; submission: ProgramSubmitted }
  | { type: 'finalized'; program: ProgramFinalized }
  | { type: 'timer'; timer: ProgrammingTimer; serverTime?: number }
  | { type: 'clock'; serverTime?: number; deferred: boolean }
  | { type: 'respond-clock' }
  | { type: 'early-hand'; cards: readonly Card[] }
  | { type: 'start'; deferred: boolean; outcome?: 'STARTED' | 'LOBBY_MEMBER_DISCONNECTED' }
  | { type: 'respond-start' }
  | { type: 'joined-state'; state: PublicGameState; hand: readonly Card[]; programSubmitted: boolean }
  | { type: 'won'; playerId: string; username: string }

export type FixtureSnapshot = {
  id: string
  cards: readonly Card[]
  state: PublicGameState
  submissions: readonly SubmitProgram[]
  choices: readonly SubmitDecisions[]
  registerUpdates: readonly UpdateRegisters[]
  entryRequests: readonly (
    | { event: 'membership.get' | 'lobby.start'; socketId: string; payload: Record<string, never> }
    | { event: 'lobby.create'; socketId: string; payload: { mapId?: MapId } }
    | { event: 'lobby.join'; socketId: string; payload: { lobbyId: string } }
  )[]
  pendingStarts: number
  pendingClocks: number
}
