import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type {
  Card,
  DecisionGroup,
  DecisionsChanged,
  RebootEffect,
  SubmitDecisions,
  ClientToServerEvents,
  LobbyState,
  ProgramResultAcknowledgement,
  ProgramResultOutcome,
  PrivateProgram,
  ProgramFinalized,
  ProgrammingTimer,
  PublicGameState,
  ServerToClientEvents,
  SubmitProgram,
  UpdateRegisters,
  User,
} from '@robo-rally/game-events'
import { Server, type Socket } from 'socket.io'
import {
  createPublicState,
  GAME_ID,
  HAND_INSTRUCTIONS,
  PLAYER_ID,
  ROBOT_ID,
  type FixtureControl,
  type FixtureSnapshot,
} from './game-fixture-data.ts'

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>
type Fixture = {
  id: string
  cards: readonly Card[]
  state: PublicGameState
  submissions: SubmitProgram[]
  choices: SubmitDecisions[]
  decisionGroup?: DecisionGroup
  rejectDecisionReply?: boolean
  dropDecisionReply?: boolean
  registerDelivery?: 'normal' | 'drop' | 'save-without-ack'
  registerUpdates: UpdateRegisters[]
  program: PrivateProgram
  sockets: Set<GameSocket>
  outcome: ProgramResultOutcome
  deferred: boolean
  entryRequests: FixtureSnapshot['entryRequests'][number][]
  deferStart: boolean
  startOutcome: 'STARTED' | 'LOBBY_MEMBER_DISCONNECTED'
  programSubmitted: boolean
  started: boolean
  pendingStarts: { socket: GameSocket; respond: () => void }[]
  clock: { serverTime?: number; deferred: boolean }
  pendingClocks: { socket: GameSocket; respond: () => void }[]
  pending: { socket: GameSocket; acknowledge: ProgramResultAcknowledgement; submission: SubmitProgram }[]
}

const fixtures = new Map<string, Fixture>()
let browserFixture: Fixture | undefined

function createFixture(): Fixture {
  const fixture: Fixture = {
    id: randomUUID(),
    cards: dealCards(),
    state: createPublicState(),
    submissions: [],
    choices: [],
    registerUpdates: [],
    program: [null, null, null, null, null],
    sockets: new Set(),
    outcome: 'ACCEPTED',
    deferred: false,
    pending: [],
    entryRequests: [],
    deferStart: false,
    startOutcome: 'STARTED',
    programSubmitted: false,
    started: false,
    pendingStarts: [],
    clock: { deferred: false },
    pendingClocks: [],
  }
  fixtures.set(fixture.id, fixture)
  return fixture
}

function dealCards(): readonly Card[] {
  return Array.from({ length: 9 }, (_, index) => ({
    id: randomUUID(),
    instruction: HAND_INSTRUCTIONS[index],
  }))
}

function snapshot(fixture: Fixture): FixtureSnapshot {
  return {
    id: fixture.id,
    cards: fixture.cards,
    state: fixture.state,
    submissions: fixture.submissions,
    choices: fixture.choices,
    registerUpdates: fixture.registerUpdates,
    entryRequests: fixture.entryRequests,
    pendingStarts: fixture.pendingStarts.length,
    pendingClocks: fixture.pendingClocks.length,
  }
}

function setDecisionGroup(
  fixture: Fixture, group?: DecisionGroup, completedReboot?: RebootEffect, startedAction?: DecisionsChanged['startedAction'],
) {
  fixture.decisionGroup = group
  const decisionPlayerId = group?.playerId ?? null
  const decision = group?.decisions[0]
  const rebootDecision = decision?.kind === 'reboot' ? decision : undefined
  fixture.state = { ...fixture.state, decisionPlayerId, rebootDecision, phase: 'EXECUTING' }
  const decisionGroup = group?.playerId === PLAYER_ID ? group : undefined
  for (const socket of fixture.sockets) socket.emit('game.decisionsChanged', { gameId: GAME_ID, decisionPlayerId, decisionGroup, rebootDecision, completedReboot, startedAction })
}

function timerChanged(fixture: Fixture, timer: ProgrammingTimer, serverTime = Date.now()) {
  fixture.state = { ...fixture.state, serverTime, programmingTimer: timer }
  for (const socket of fixture.sockets) socket.emit('program.timerChanged', { gameId: GAME_ID, serverTime, timer })
}

function acknowledgeProgram(
  fixture: Fixture,
  sender: GameSocket,
  acknowledge: ProgramResultAcknowledgement,
  outcome: ProgramResultOutcome,
  submission: SubmitProgram,
) {
  acknowledge({ outcome })
  if (outcome === 'ACCEPTED') {
    const cards: readonly Card[] = submission.cardIds.map((id) => fixture.cards.find((card) => card.id === id)!)
    fixture.program = cards as PrivateProgram
    fixture.programSubmitted = true
    sender.emit('program.finalized', {
      gameId: GAME_ID, playerId: PLAYER_ID, reason: 'SUBMITTED', cards: cards as ProgramFinalized['cards'],
    })
    for (const observer of fixture.sockets) {
      observer.emit('game.registersChanged', {
        gameId: GAME_ID, playerId: PLAYER_ID,
        registers: [{ status: 'HIDDEN' }, { status: 'HIDDEN' }, { status: 'HIDDEN' }, { status: 'HIDDEN' }, { status: 'HIDDEN' }],
      })
      observer.emit('program.submitted', {
        gameId: GAME_ID, playerId: PLAYER_ID,
      })
    }
    if (fixture.state.programmingTimer.status === 'IDLE') timerChanged(fixture, { status: 'RUNNING', deadline: Date.now() + 30_000 })
  }
}

function controlFixture(fixture: Fixture, control: FixtureControl) {
  switch (control.type) {
    case 'player-left':
      fixture.state = {
        ...fixture.state,
        players: fixture.state.players.filter((player) => player.playerId !== control.player.playerId),
        robots: fixture.state.robots.filter((robot) => robot.robotId !== control.player.robotId),
      }
      for (const socket of fixture.sockets) socket.emit('game.playerLeft', control.player)
      break
    case 'decision-group':
      fixture.rejectDecisionReply = control.rejectFirstReply
      fixture.dropDecisionReply = control.dropReply
      setDecisionGroup(fixture, control.group, control.completedReboot, control.startedAction)
      break
    case 'assembly-closed':
      for (const socket of fixture.sockets) socket.emit('game.assemblyClosed', { gameId: GAME_ID })
      break
    case 'votes':
      for (const socket of fixture.sockets) socket.emit('game.votesChanged', { gameId: GAME_ID, proposals: control.proposals })
      break
    case 'connection-changed':
      for (const socket of fixture.sockets) socket.emit('game.playerConnectionChanged', control.payload)
      break
    case 'registers-changed':
      for (const socket of fixture.sockets) socket.emit('game.registersChanged', control.payload)
      break
    case 'damage-counts':
      for (const socket of fixture.sockets) socket.emit('cards.damageChanged', control.payload)
      break
    case 'hand':
      for (const socket of fixture.sockets) socket.emit('cards.dealt', control.hand)
      if (control.hand.gameId === GAME_ID && control.hand.playerId === PLAYER_ID) timerChanged(fixture, { status: 'IDLE' })
      break
    case 'submitted':
      for (const socket of fixture.sockets) socket.emit('program.submitted', control.submission)
      break
    case 'finalized':
      if (control.program.gameId === GAME_ID && control.program.playerId === PLAYER_ID) {
        fixture.program = control.program.cards
        fixture.programSubmitted = true
      }
      for (const socket of fixture.sockets) socket.emit('program.finalized', control.program)
      break
    case 'timer':
      timerChanged(fixture, control.timer, control.serverTime)
      break
    case 'clock':
      fixture.clock = { serverTime: control.serverTime, deferred: control.deferred }
      break
    case 'respond-clock':
      for (const pending of fixture.pendingClocks.splice(0)) pending.respond()
      break
    case 'deal':
      for (const socket of fixture.sockets) socket.emit('cards.dealt', {
        gameId: GAME_ID, playerId: PLAYER_ID, cards: fixture.cards,
      })
      timerChanged(fixture, { status: 'IDLE' })
      break
    case 'early-hand':
      // Exercise out-of-order delivery without changing the authoritative join hand.
      for (const socket of fixture.sockets) socket.emit('cards.dealt', {
        gameId: GAME_ID, playerId: PLAYER_ID, cards: control.cards,
      })
      break
    case 'register-delivery':
      fixture.registerDelivery = control.mode
      break
    case 'disconnect':
      for (const socket of fixture.sockets) socket.conn.close()
      break
    case 'start':
      fixture.startOutcome = control.outcome ?? 'STARTED'
      fixture.deferStart = control.deferred
      break
    case 'respond-start':
      for (const pending of fixture.pendingStarts.splice(0)) pending.respond()
      break
    case 'joined-state':
      fixture.state = control.state
      fixture.cards = control.hand
      fixture.programSubmitted = control.programSubmitted
      fixture.program = [null, null, null, null, null]
      break
    case 'won':
      fixture.state = { ...fixture.state, winner: { playerId: control.playerId, username: control.username } }
      for (const socket of fixture.sockets) {
        socket.emit('game.won', { gameId: fixture.state.gameId, playerId: control.playerId, username: control.username })
      }
      break
    case 'submission':
      fixture.outcome = control.outcome
      fixture.deferred = control.deferred
      break
    case 'acknowledge':
      for (const pending of fixture.pending.splice(0)) {
        acknowledgeProgram(fixture, pending.socket, pending.acknowledge, control.outcome, pending.submission)
      }
      break
    case 'inject-environment':
      for (const socket of fixture.sockets) socket.emit('environment.stepResolved', control.result)
      break
    case 'round': {
      let robots = fixture.state.robots
      let players = fixture.state.players
      for (const action of control.actions) {
        if (action.gameId !== fixture.state.gameId) throw new Error('Round result belongs to another game')
        const changes = 'kind' in action ? action.robots ?? []
          : [{ robotId: action.robotId, position: action.position }, ...action.pushedRobots]
        robots = robots.map((robot) => {
          const position = changes.find((change) => change.robotId === robot.robotId)?.position
          return position === undefined ? robot : { ...robot, position }
        })
        if ('kind' in action && action.kind === 'CHECKPOINTS') {
          players = players.map((player) => {
            const progress = action.checkpointProgress.find((change) => change.playerId === player.playerId)
            return progress ? { ...player, lastCheckpoint: progress.lastCheckpoint } : player
          })
        }
      }
      timerChanged(fixture, { status: 'CLOSED' })
      fixture.state = { ...fixture.state, phase: 'PROGRAMMING', robots, players }
      fixture.cards = dealCards()
      fixture.program = [null, null, null, null, null]
      fixture.programSubmitted = false
      for (const socket of fixture.sockets) {
        for (const action of control.actions) {
          if ('kind' in action) socket.emit('environment.stepResolved', action)
          else socket.emit('robot.actionResolved', action)
        }
        if (!control.deferHand) socket.emit('cards.dealt', {
          gameId: GAME_ID, playerId: PLAYER_ID, cards: fixture.cards,
        })
      }
      if (!control.deferHand) timerChanged(fixture, { status: 'IDLE' })
      break
    }
  }
}

// The ids the game-service seeds, so what the client sends back is something the
// real server's lobby.create schema would accept.
const EMPTY_MAP_ID = 'b5d60245-1b28-4970-ab36-4ed34ea6f621'
const TEST_MAP_ID = 'd04a8035-abc8-4a5e-bffb-18f968043095'

const mapSvg: Record<string, string> = {
  [EMPTY_MAP_ID]: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 3"><rect width="3" height="3" fill="#6b7280"/><path d="M1 0V3M2 0V3M0 1H3M0 2H3" stroke="#d1d5db" stroke-width="0.05"/></svg>',
  [TEST_MAP_ID]: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><rect width="4" height="3" fill="#6b7280"/><path d="M1 0V3M2 0V3M3 0V3M0 1H4M0 2H4" stroke="#d1d5db" stroke-width="0.05"/></svg>',
}

const robotSheet = (viewBox: string, shape: string) => `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">${
  Array.from({ length: 8 }, (_, index) => `<symbol id="r${index}" viewBox="${viewBox}">${shape}</symbol>`).join('')
}</svg>`

const httpServer = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1:4174')
  const send = (status: number, body: unknown) => {
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(body))
  }

  if (url.pathname === '/health') {
    send(200, { ready: true })
    return
  }
  if (url.pathname === '/api/robot-designs') {
    send(200, [
      { id: 'fork-clamp', name: 'Fork Clamp', sprite: robotSheet('0 0 84 84', '<rect x="22" y="28" width="40" height="38" rx="4" fill="var(--robot-colour)" />'), previewSize: 150, retired: false },
      { id: 'tank', name: 'Tank', sprite: robotSheet('0 0 57 87', '<rect x="16" y="35" width="26" height="41" rx="3" fill="var(--robot-colour)" />'), previewSize: 175, retired: false },
    ])
    return
  }
  if (url.pathname === '/api/colors') {
    send(200, [
      { hex: '#4d8deb', name: 'Blue' },
      { hex: '#4caf70', name: 'Green' },
      { hex: '#db79a8', name: 'Pink' },
      { hex: '#a67de0', name: 'Purple' },
      { hex: '#e55f5f', name: 'Red' },
      { hex: '#ffc107', name: 'Yellow' },
    ])
    return
  }
  if (url.pathname === '/api/maps') {
    send(200, [
      {
        id: EMPTY_MAP_ID, name: 'Empty Map', difficulty: 'Beginner', gameLength: 'Short',
        width: 21, height: 15, checkpointCount: 2, retired: false,
      },
      {
        id: TEST_MAP_ID, name: 'Test Map', difficulty: 'Beginner', gameLength: 'Medium',
        width: 16, height: 15, checkpointCount: 2, retired: false,
      },
    ])
    return
  }
  const icon = /^\/api\/maps\/([^/]+)\/icon$/.exec(url.pathname)
  if (icon) {
    const svg = mapSvg[icon[1]]
    if (!svg) {
      send(404, { error: 'Map not found' })
      return
    }
    response.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600' })
    response.end(svg)
    return
  }
  if (url.pathname === '/fixtures' && request.method === 'POST') {
    const fixture = createFixture()
    send(201, snapshot(fixture))
    return
  }

  const fixture = fixtures.get(url.pathname.split('/')[2])
  if (!fixture) {
    send(404, { error: 'Fixture not found' })
    return
  }
  if (request.method === 'DELETE') {
    for (const socket of fixture.sockets) socket.disconnect(true)
    fixtures.delete(fixture.id)
    send(200, { deleted: true })
    return
  }
  if (request.method === 'POST') {
    try {
      const chunks: Buffer[] = []
      for await (const chunk of request) chunks.push(Buffer.from(chunk))
      controlFixture(fixture, JSON.parse(Buffer.concat(chunks).toString()) as FixtureControl)
    } catch (error) {
      send(400, { error: String(error) })
      return
    }
  }
  send(200, snapshot(fixture))
})

const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  connectionStateRecovery: {},
  cors: { origin: 'http://127.0.0.1:4173', allowedHeaders: ['x-fixture-id', 'x-fixture-user'] },
})

io.on('connection', (socket) => {
  const fixtureId = socket.handshake.headers['x-fixture-id']
  let fixture = typeof fixtureId === 'string' ? fixtures.get(fixtureId) : undefined
  if (!fixture && typeof fixtureId !== 'string') {
    browserFixture ??= createFixture()
    fixture = browserFixture
  }
  if (!fixture) {
    socket.disconnect(true)
    return
  }
  fixture.sockets.add(socket)
  const usernameHeader = socket.handshake.headers['x-fixture-user']
  const username = typeof usernameHeader === 'string' ? usernameHeader : 'Player 1'
  const user: User = { userId: username, username }

  let lobby: LobbyState | undefined
  const initialization = () => ({
    outcome: 'JOINED' as const,
    assignment: { gameId: GAME_ID, playerId: PLAYER_ID, robotId: ROBOT_ID },
    ...(fixture.decisionGroup?.playerId === PLAYER_ID && { decisionGroup: fixture.decisionGroup }),
    state: { ...fixture.state, serverTime: Date.now() }, hand: fixture.cards, program: fixture.program, programSubmitted: fixture.programSubmitted,
  })
  const maps = [
    { id: EMPTY_MAP_ID, name: 'Empty Map' },
    { id: TEST_MAP_ID, name: 'Test Map' },
  ]
  const lobbyState = (mapId = maps[1]!.id, lobbyName = 'Lobby 1'): LobbyState => {
    return {
      lobbyId: GAME_ID, name: lobbyName, mapId, ownerUserId: user.userId,
      playerCount: 1, maxPlayers: 6, players: [{ ...user, robotDesignId: 'fork-clamp', colorHex: '#4d8deb', connected: true }],
    }
  }
  socket.on('clock.get', (_, acknowledge) => {
    // Capture before deferring to simulate time spent delivering the reply.
    const serverTime = fixture.clock.serverTime ?? Date.now()
    const respond = () => acknowledge({ outcome: 'CLOCK', serverTime })
    if (fixture.clock.deferred) fixture.pendingClocks.push({ socket, respond })
    else respond()
  })
  socket.on('membership.get', (_, acknowledge) => {
    fixture.entryRequests.push({ event: 'membership.get', socketId: socket.id, payload: {} })
    acknowledge(fixture.started ? { outcome: 'IN_GAME', initialization: initialization(), user }
      : lobby ? { outcome: 'IN_LOBBY', lobby, user } : { outcome: 'NO_MEMBERSHIP', user })
  })
  socket.on('lobby.list', (_, acknowledge) => acknowledge({ outcome: 'LOBBIES_FOUND', lobbies: [lobbyState()] }))
  socket.on('lobby.create', (payload, acknowledge) => {
    fixture.entryRequests.push({ event: 'lobby.create', socketId: socket.id, payload })
    lobby = lobbyState(payload.mapId, payload.name)
    acknowledge({ outcome: 'LOBBY_JOINED', lobby })
  })
  socket.on('lobby.join', (payload, acknowledge) => {
    fixture.entryRequests.push({ event: 'lobby.join', socketId: socket.id, payload })
    lobby = lobbyState()
    acknowledge({ outcome: 'LOBBY_JOINED', lobby })
  })
  socket.on('lobby.selectRobot', (payload, acknowledge) => {
    if (!lobby) return acknowledge({ outcome: 'NOT_A_MEMBER' })
    lobby = {
      ...lobby,
      players: lobby.players.map((player) => player.userId === user.userId
        ? { ...player, robotDesignId: payload.robotDesignId } : player),
    }
    acknowledge({ outcome: 'ROBOT_SELECTED', lobby })
  })
  socket.on('lobby.leave', (_, acknowledge) => {
    lobby = undefined
    acknowledge({ outcome: 'LEFT' })
  })
  socket.on('lobby.start', (payload, acknowledge) => {
    fixture.entryRequests.push({ event: 'lobby.start', socketId: socket.id, payload })
    if (fixture.startOutcome !== 'STARTED') return acknowledge({ outcome: fixture.startOutcome })
    fixture.started = true
    const respond = () => {
      socket.emit('game.started', { initialization: initialization() })
      acknowledge({ outcome: 'STARTED', gameId: GAME_ID })
    }
    if (fixture.deferStart) fixture.pendingStarts.push({ socket, respond })
    else respond()
  })
  socket.on('game.leave', (_, acknowledge) => {
    fixture.started = false
    lobby = undefined
    acknowledge({ outcome: 'LEFT' })
  })

  socket.on('game.updateRegisters', (payload, acknowledge) => {
    fixture.registerUpdates.push(payload)
    if (fixture.registerDelivery === 'drop') return
    const program: readonly (Card | null)[] = payload.cardIds.map((id) =>
      id === null ? null : fixture.cards.find((card) => card.id === id)!,
    )
    fixture.program = program as PrivateProgram
    if (fixture.registerDelivery === 'save-without-ack') return
    acknowledge({ outcome: 'ACCEPTED' })
  })

  socket.on('upgrade.buy', ({ cardId }, acknowledge) => {
    const card = fixture.state.upgradeShop?.cards.find(item => item.cardId === cardId)
    if (!card) return acknowledge({ outcome: 'CARD_NOT_IN_SHOP' })
    const player = fixture.state.players[0]
    const energy = player.energy - card.cost
    const updated = { ...player, energy, upgrades: [...player.upgrades, card] }
    fixture.state = { ...fixture.state, players: fixture.state.players.map(item => item === player ? updated : item) }
    acknowledge({ outcome: 'ACCEPTED' })
    socket.emit('upgrade.bought', { gameId: GAME_ID, playerId: PLAYER_ID, card, energy })
    socket.emit('upgrade.shopChanged', { gameId: GAME_ID, shop: { cards: [], buyerId: null } })
  })
  socket.on('upgrade.done', (_, acknowledge) => {
    acknowledge({ outcome: 'ACCEPTED' })
    socket.emit('cards.dealt', { gameId: GAME_ID, playerId: PLAYER_ID, cards: fixture.cards })
    timerChanged(fixture, { status: 'IDLE' })
  })
  socket.on('upgrade.use', ({ cardId }, acknowledge) => {
    const player = fixture.state.players[0]
    const card = player.upgrades.find(item => item.cardId === cardId && item.upgrade === 'RECHARGE')
    if (!card) return acknowledge({ outcome: 'UPGRADE_NOT_OWNED' })
    acknowledge({ outcome: 'ACCEPTED' })
    socket.emit('upgrade.used', { gameId: GAME_ID, playerId: PLAYER_ID, card, energy: player.energy + 3 })
  })
  socket.on('program.submit', (payload, acknowledge) => {
    fixture.submissions.push(payload)
    const valid = payload.cardIds.length === 5
      && new Set(payload.cardIds).size === 5
      && payload.cardIds.every((id) => fixture.cards.some((card) => card.id === id))
    if (!valid) {
      acknowledge({ outcome: 'INVALID_PROGRAM' })
    } else if (fixture.deferred) {
      fixture.pending.push({ socket, acknowledge, submission: payload })
    } else {
      acknowledgeProgram(fixture, socket, acknowledge, fixture.outcome, payload)
    }
  })

  socket.on('game.submitDecisions', (payload, acknowledge) => {
    const group = fixture.decisionGroup
    if (!group || group.playerId !== PLAYER_ID || group.id !== payload.groupId
      || payload.answers.length !== group.decisions.length
      || !group.decisions.every(({ id, options }) => options.some((option) =>
        payload.answers.some((answer) => answer.decisionId === id && answer.option === option)))) {
      acknowledge({ outcome: 'INVALID_DECISIONS' })
      return
    }
    if (fixture.dropDecisionReply) return
    if (fixture.rejectDecisionReply) {
      fixture.rejectDecisionReply = false
      acknowledge({ outcome: 'INVALID_DECISIONS' })
      return
    }
    fixture.choices.push(payload)
    acknowledge({ outcome: 'ACCEPTED' })
    if (group.decisions[0].kind !== 'reboot') setDecisionGroup(fixture)
  })

  socket.on('disconnect', () => {
    fixture.sockets.delete(socket)
    fixture.pending = fixture.pending.filter((pending) => pending.socket !== socket)
    fixture.pendingStarts = fixture.pendingStarts.filter((pending) => pending.socket !== socket)
    fixture.pendingClocks = fixture.pendingClocks.filter((pending) => pending.socket !== socket)
  })
})

httpServer.listen(4174, '127.0.0.1')
