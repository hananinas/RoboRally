import { UpgradeShop } from '@/domain/game/UpgradeShop'
import { randomUUID } from 'node:crypto'
import { resolveRobotAction } from './activationTestHelper.js'
import { submitProgramSchema, type Instruction, type VoteProposal, type VotesChanged } from '@robo-rally/game-events'
import type { ClientToServerEvents, CardsDealt, GameWon, RobotActionResolved, GameInitialization, PlayerConnectionChanged, EnvironmentStepResolved, ServerToClientEvents } from '@robo-rally/game-events'
import { io, type Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { DECK_INSTRUCTIONS, Game, createBoard, type BoardLayout } from '@/domain/game/index'
import { EMPTY_MAP_ID, EMPTY_MAP_LAYOUT, TEST_MAP_ID, TEST_MAP_LAYOUT } from './fixtures/boardLayouts.ts'
import { Deck, HAND_SIZE } from '@/domain/game/Deck'
import type { SocketGateway } from '@/transport/socketio/socketGateway'
import { sessionRooms, startTestSocketServer } from './gameServerTestHelper.ts'
import { createFakeGameRepository } from './repositoryTestHelper.ts'
import * as gameSessionModule from '@/application/game/GameSession'
import * as actionSchedulerModule from '@/application/game/actionScheduler'
import type { SessionStore } from '@/application/auth/sessionStore'
import { authCookieHeader } from './authTestHelper.ts'

type Client = Socket<ServerToClientEvents, ClientToServerEvents>
// Captured before any spy replaces it, so a staged game is still built for real.
const buildGame = Game.fromSnapshot.bind(Game)

describe('started game membership over Socket.IO', () => {
  let server: SocketGateway
  let sessionStore: SessionStore
  let url: string
  let clients: Client[]
  let contexts: MockInstance<typeof gameSessionModule.GameSession>
  let gameRepository: ReturnType<typeof createFakeGameRepository>
  beforeEach(async () => {
    clients = []
    contexts = vi.spyOn(gameSessionModule, 'GameSession')
    await start()
  })
  async function start() {
    gameRepository = createFakeGameRepository()
    ;({ server, sessionStore, url } = await startTestSocketServer({ gameRepository }))
  }
  afterEach(async () => {
    for (const client of clients) client.disconnect()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    vi.restoreAllMocks()
  })
  function currentGame(): Game {
    const latest = contexts.mock.results.at(-1)
    if (!latest) throw new Error('No game has started yet')
    return (latest.value as gameSessionModule.GameSession).game
  }
  async function connect(username: string): Promise<Client> {
    const client: Client = io(url, {
      autoConnect: false, transports: ['websocket'], reconnection: false, ackTimeout: 1000,
      extraHeaders: authCookieHeader(sessionStore, username, username),
    })
    clients.push(client)
    const connected = new Promise<void>((resolve) => client.once('connect', resolve))
    client.connect()
    await connected
    return client
  }
  async function getSnapshot(client: Client): Promise<GameInitialization> {
    const result = await client.emitWithAck('membership.get', {})
    if (result.outcome !== 'IN_GAME') throw new Error(result.outcome)
    return result.initialization
  }
  // Robots spawn on start tiles in order, so overriding them is how a test chooses
  // where each robot begins. Everything else about the map stays as it is.
  function stageNextGame(options: {
    startTiles: readonly (readonly [x: number, y: number])[]
    deck?: readonly Instruction[]
    layout?: BoardLayout
  }): void {
    vi.spyOn(Game, 'fromSnapshot').mockImplementationOnce(({ id, name }) => buildGame({
      id,
      name,
      board: createBoard({ ...(options.layout ?? EMPTY_MAP_LAYOUT), startTiles: options.startTiles }),
      snapshot: {
        completedRounds: 0,
        players: options.startTiles.map(([x, y]) => {
          const deck = Deck.fromTemplate(options.deck ?? DECK_INSTRUCTIONS)
          const hand = deck.draw(HAND_SIZE)
          return {
            playerId: randomUUID(),
            position: { x, y },
            orientation: 'NORTH' as const,
            lastCheckpoint: 0,
            upgrades: [],
            energy: 5,
            hand: hand.map((card) => ({ id: card.id, instruction: card.instruction })),
            deck: deck.snapshot,
          }
        }),
        upgradeShop: UpgradeShop.withFullDeck().snapshot,
        energyCubes: [],
      },
    }))
  }
  async function startGame(names: string[], mapId: string = EMPTY_MAP_ID) {
    const members = await Promise.all(names.map(connect))
    const created = await members[0].emitWithAck('lobby.create', { mapId })
    if (created.outcome !== 'LOBBY_JOINED') throw new Error(created.outcome)
    const { lobbyId } = created.lobby
    for (const member of members.slice(1)) await member.emitWithAck('lobby.join', { lobbyId })
    const ready = members.map((member) => new Promise<GameInitialization>((resolve) => member.once('game.started', ({ initialization }) => resolve(initialization))))
    expect((await members[0].emitWithAck('lobby.start', {})).outcome).toBe('STARTED')
    return { members, initializations: await Promise.all(ready) }
  }
  async function connectWithSessionId(username: string, expiresInSeconds = 3600): Promise<{ client: Client; sessionId: string }> {
    const sessionId = sessionStore.create(username, username, 'test-id-token', 'test-refresh-token', expiresInSeconds)
    const client: Client = io(url, {
      autoConnect: false, transports: ['websocket'], reconnection: false, ackTimeout: 1000,
      extraHeaders: { Cookie: `game_session=${sessionId}` },
    })
    clients.push(client)
    const connected = new Promise<void>((resolve) => client.once('connect', resolve))
    client.connect()
    await connected
    return { client, sessionId }
  }
  async function disconnect(client: Client, recoverable = false) {
    const closed = new Promise((resolve) => server.sockets.sockets.get(client.id!)!.once('disconnect', resolve))
    if (recoverable) client.io.engine.close()
    else client.disconnect()
    await closed
  }
  const submission = (initial: GameInitialization) => submitProgramSchema.parse({
    cardIds: initial.hand.slice(0, 5).map((card) => card.id),
  })
  function keepRebootFacing(client: Client, joined: GameInitialization) {
    client.on('game.decisionsChanged', ({ rebootDecision: choice, decisionPlayerId }) => {
      if (choice && decisionPlayerId === joined.assignment.playerId) client.emit(
        'game.submitDecisions', { groupId: choice.id, answers: [{ decisionId: choice.id, option: choice.orientation }] }, () => {},
      )
    })
  }
  // Deck.draw is fixed to always take the front of the pile (see test/setup.ts), so
  // the first card of every freshly dealt hand is deterministically a MOVE_1.
  function raw(client: Client, event: string, payload: unknown): Promise<unknown> {
    return (client.emitWithAck as (event: string, payload: unknown) => Promise<unknown>)(event, payload)
  }
  function upgradeStarted(members: Client[]): Promise<unknown> {
    return Promise.all(members.map((member) => new Promise((resolve) => member.once('upgrade.started', resolve))))
  }
  async function finishUpgrade(members: Client[]): Promise<void> {
    for (const member of members) expect(await member.emitWithAck('upgrade.done', {})).toEqual({ outcome: 'ACCEPTED' })
  }

  it('awards private damage for two robot shots and resumes after choosing a substitute', async () => {
    stageNextGame({
      startTiles: [[7, 7], [10, 7], [13, 7]],
      deck: ['TURN_RIGHT', 'U_TURN', 'TURN_LEFT', 'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1'],
    })
    const { members: [left, target, right], initializations } = await startGame(['left', 'target', 'right'])
    const game = currentGame()
    while (game['damageSupply'].snapshot.SPAM > 1) game['damageSupply'].draw('SPAM')

    const leftDamage = vi.fn()
    left.on('cards.damageChanged', leftDamage)
    const received = vi.fn()
    target.on('cards.damageChanged', (counts) => received(counts))
    const decision = new Promise<NonNullable<Parameters<ServerToClientEvents['game.decisionsChanged']>[0]['decisionGroup']>>((resolve) => {
      target.on('game.decisionsChanged', ({ decisionGroup }) => {
        if (decisionGroup?.decisions[0].kind === 'damage') resolve(decisionGroup)
      })
    })
    const volley = new Promise<EnvironmentStepResolved>((resolve) => {
      left.on('environment.stepResolved', (step) => {
        if (step.kind === 'ROBOT_LASERS') resolve(step)
      })
    })
    for (const [index, member] of [left, target, right].entries()) {
      const hand = initializations[index].hand
      const first = hand.find(({ instruction }) => instruction === (['TURN_RIGHT', 'U_TURN', 'TURN_LEFT'] as const)[index])!
      const cards = [first, ...hand.filter(({ instruction }) => instruction === 'MOVE_1').slice(0, 4)]
      expect(await member.emitWithAck('program.submit', submitProgramSchema.parse({ cardIds: cards.map(({ id }) => id) })))
        .toEqual({ outcome: 'ACCEPTED' })
    }

    const group = await decision
    const [choice] = group.decisions
    expect(choice).toMatchObject({ kind: 'damage', instruction: 'SPAM', options: ['TROJAN_HORSE', 'WORM', 'VIRUS'] })
    expect(game.currentRegister).toBe(0)
    expect(await target.emitWithAck('game.submitDecisions', {
      groupId: group.id, answers: [{ decisionId: choice.id, option: 'VIRUS' }],
    })).toEqual({ outcome: 'ACCEPTED' })

    const hit = { strength: 1, cells: 3, end: 'ROBOT', robotId: initializations[1].assignment.robotId }
    const step = await volley
    expect(step).toMatchObject({ kind: 'ROBOT_LASERS', beams: expect.arrayContaining([
      { ...hit, origin: { x: 7, y: 7 }, orientation: 'EAST' },
      { ...hit, origin: { x: 13, y: 7 }, orientation: 'WEST' },
    ]) })
    expect('beams' in step && step.beams).toHaveLength(2)
    await vi.waitFor(() => expect(received).toHaveBeenCalledWith({ gameId: game.id, drawPile: 0, discardPile: 2 }))
    expect(game.players[1].heldDamage).toEqual(['SPAM', 'VIRUS'])
    expect(leftDamage).not.toHaveBeenCalled()
  })

  it('acknowledges fresh clock samples without game membership or broadcasts', async () => {
    const client = await connect('Dane')
    const broadcasts: string[] = []
    client.onAny((name) => broadcasts.push(name))
    expect(await raw(client, 'clock.get', { extra: true })).toEqual({ outcome: 'INVALID_REQUEST' })
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
    expect(await client.emitWithAck('clock.get', {})).toEqual({ outcome: 'CLOCK', serverTime: now })
    clock.mockReturnValue(now + 100)
    expect(await client.emitWithAck('clock.get', {})).toEqual({ outcome: 'CLOCK', serverTime: now + 100 })
    expect((await client.emitWithAck('membership.get', {})).outcome).toBe('NO_MEMBERSHIP')
    expect(broadcasts).toEqual([])
  })

  it('joins every connection to a room naming its own user', async () => {
    const dane = await connect('Dane')
    const bence = await connect('Bence')

    expect(server.sockets.sockets.get(dane.id!)!.rooms).toContain('user:Dane')
    expect(server.sockets.sockets.get(bence.id!)!.rooms).toContain('user:Bence')
    expect(server.sockets.sockets.get(dane.id!)!.rooms).not.toContain('user:Bence')
  })

  it('rejects malformed session requests and starts with no session', async () => {
    const client = await connect('Dane')
    expect(await raw(client, 'membership.get', { gameId: 'irrelevant' })).toEqual({ outcome: 'INVALID_REQUEST' })
    expect(await client.emitWithAck('membership.get', {})).toEqual({ outcome: 'NO_MEMBERSHIP', user: { userId: 'Dane', username: 'Dane' } })
    expect(sessionRooms(server.sockets.sockets.get(client.id!)!)).toEqual(new Set([client.id]))
  })
  it('returns the same assignment and hand on repeated session discovery', async () => {
    const { members: [first], initializations: [initial] } = await startGame(['First', 'Second'])
    const repeated = await getSnapshot(first)
    expect(repeated).toEqual({ ...initial, state: { ...initial.state, serverTime: expect.any(Number) } })
    expect(currentGame().players).toHaveLength(2)
  })
  it('rejects nonmember and foreign-hand submissions', async () => {
    const { members: [first, second], initializations: [initial, other] } = await startGame(['First', 'Second'])
    const outsider = await connect('Outside')
    expect(await outsider.emitWithAck('program.submit', submission(initial))).toEqual({ outcome: 'NOT_A_MEMBER' })
    expect(await second.emitWithAck('program.submit', submission(initial))).toEqual({ outcome: 'INVALID_PROGRAM' })
    expect(await first.emitWithAck('program.submit', submission(initial))).toEqual({ outcome: 'ACCEPTED' })
    expect((await getSnapshot(first)).programSubmitted).toBe(true)
    expect((await getSnapshot(second)).hand).toEqual(other.hand)
  })
  it.each(['SANDBOX_ROUTINE', 'WEASEL_ROUTINE'] as const)('restores a %s decision and resumes activation once', async (routine) => {
    stageNextGame({
      startTiles: [[2, 2], [0, 2]],
      deck: [routine, 'AGAIN', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT', 'TURN_LEFT'],
    })
    const { members: [first, observer], initializations: [initial, other] } = await startGame(['First', 'Observer'])
    const outsider = await connect('Outside')
    const waiting = new Promise<Parameters<ServerToClientEvents['game.decisionsChanged']>[0]>((resolve) =>
      observer.once('game.decisionsChanged', resolve),
    )
    const announced = new Promise<Parameters<ServerToClientEvents['game.decisionsChanged']>[0]>((resolve) =>
      first.once('game.decisionsChanged', resolve),
    )
    expect(await first.emitWithAck('program.submit', submission(initial))).toEqual({ outcome: 'ACCEPTED' })
    const observerCards = other.hand.filter(({ instruction }) => instruction !== routine)
      .sort((a, b) => Number(a.instruction === 'AGAIN') - Number(b.instruction === 'AGAIN'))
    expect(await observer.emitWithAck('program.submit', submitProgramSchema.parse({
      cardIds: observerCards.map(({ id }) => id),
    }))).toEqual({ outcome: 'ACCEPTED' })
    const { decisionGroup } = await announced
    expect(await waiting).toEqual({ gameId: initial.assignment.gameId, decisionPlayerId: initial.assignment.playerId })
    expect((await getSnapshot(observer)).decisionGroup).toBeUndefined()
    expect(decisionGroup).toMatchObject({ playerId: initial.assignment.playerId, decisions: [{ registerIndex: 0 }] })
    const answer = { groupId: decisionGroup!.id, answers: [{ decisionId: decisionGroup!.decisions[0].id, option: 'TURN_RIGHT' }] }
    expect(await outsider.emitWithAck('game.submitDecisions', answer)).toEqual({ outcome: 'NOT_A_MEMBER' })
    expect(await observer.emitWithAck('game.submitDecisions', answer)).toEqual({ outcome: 'INVALID_DECISIONS' })
    expect(await first.emitWithAck('game.submitDecisions', { ...answer, answers: [] })).toEqual({ outcome: 'INVALID_DECISIONS' })
    expect(await first.emitWithAck('game.submitDecisions', {
      ...answer,
      answers: [...answer.answers, { decisionId: '11111111-1111-4111-8111-111111111115', option: 'TURN_LEFT' }],
    })).toEqual({ outcome: 'INVALID_DECISIONS' })
    expect(await first.emitWithAck('game.submitDecisions', { ...answer, answers: [{ ...answer.answers[0], option: 'AGAIN' }] })).toEqual({ outcome: 'INVALID_DECISIONS' })

    await disconnect(first)
    const returning = await connect('First')
    expect((await getSnapshot(returning)).decisionGroup).toEqual(decisionGroup)
    const acted = new Promise<RobotActionResolved>((resolve) => returning.once('robot.actionResolved', resolve))
    const repeat = new Promise<Parameters<ServerToClientEvents['game.decisionsChanged']>[0]>((resolve) => {
      returning.on('game.decisionsChanged', (event) => {
        if (event.decisionGroup) resolve(event)
      })
    })
    expect(await returning.emitWithAck('game.submitDecisions', answer)).toEqual({ outcome: 'ACCEPTED' })
    expect(await acted).toMatchObject({ resolvedInstruction: 'TURN_RIGHT', registerIndex: 0 })
    const { decisionGroup: next } = await repeat
    expect(next?.decisions[0]).toMatchObject({ instruction: routine, registerIndex: 1 })
    expect(await returning.emitWithAck('game.submitDecisions', answer)).toEqual({ outcome: 'INVALID_DECISIONS' })

    const upgrade = upgradeStarted([observer])
    expect(await returning.emitWithAck('game.leave', {})).toEqual({ outcome: 'LEFT' })
    await upgrade
    const nextHand = new Promise((resolve) => observer.once('cards.dealt', resolve))
    await finishUpgrade([observer])
    await nextHand
    expect((await getSnapshot(observer)).state).toMatchObject({ decisionPlayerId: null, phase: 'PROGRAMMING' })
  })

  it('revokes room access and frees occupancy when a member explicitly leaves', async () => {
    const { members: [first, second], initializations: [initial] } = await startGame(['First', 'Second'])
    const game = currentGame()
    const left = new Promise((resolve) => second.once('game.playerLeft', resolve))
    expect(await raw(first, 'game.leave', { extra: true })).toEqual({ outcome: 'INVALID_REQUEST' })
    expect(await first.emitWithAck('game.leave', {})).toEqual({ outcome: 'LEFT' })
    expect(await left).toEqual({ gameId: game.id, playerId: initial.assignment.playerId, robotId: initial.assignment.robotId })
    expect(() => game.getRobotPosition(initial.assignment.robotId)).toThrow()
    expect(sessionRooms(server.sockets.sockets.get(first.id!)!)).toEqual(new Set([first.id]))
    expect(await first.emitWithAck('membership.get', {})).toEqual({ outcome: 'NO_MEMBERSHIP', user: { userId: 'First', username: 'First' } })
    expect(await first.emitWithAck('program.submit', submission(initial))).toEqual({ outcome: 'NOT_A_MEMBER' })
  })
  it('completes the programming barrier when an unsubmitted member leaves', async () => {
    const { members: [first, second], initializations: [initial] } = await startGame(['First', 'Second'])
    const game = currentGame()
    await first.emitWithAck('program.submit', submission(initial))
    const upgrade = upgradeStarted([first])
    await second.emitWithAck('game.leave', {})
    await upgrade
    expect(game.lastActivePhase).toBe('upgrade')
    const hand = new Promise<CardsDealt>((resolve) => first.once('cards.dealt', resolve))
    await finishUpgrade([first])
    const dealt = await hand
    expect(dealt).toMatchObject({ gameId: game.id, playerId: initial.assignment.playerId })
    expect(dealt.cards).toHaveLength(HAND_SIZE)
    expect(game.lastActivePhase).toBe('programming')
  })
  describe('upgrade phase', () => {
    async function concludeRound() {
      const { members, initializations } = await startGame(['First', 'Second'])
      const game = currentGame()
      const upgrade = upgradeStarted(members)
      for (const [index, member] of members.entries()) {
        expect(await member.emitWithAck('program.submit', submission(initializations[index]))).toEqual({ outcome: 'ACCEPTED' })
      }
      await upgrade
      return { members, initializations, game }
    }

    it('rejects upgrade.done outside the upgrade phase', async () => {
      const { members: [first] } = await startGame(['First', 'Second'])
      expect(await first.emitWithAck('upgrade.done', {})).toEqual({ outcome: 'WRONG_PHASE' })
      expect(currentGame().lastActivePhase).toBe('programming')
    })

    it('rejects upgrade.done with a non-empty payload', async () => {
      const { members: [first], game } = await concludeRound()
      expect(await raw(first, 'upgrade.done', { playerId: 'x' })).toEqual({ outcome: 'INVALID_REQUEST' })
      expect(game.lastActivePhase).toBe('upgrade')
    })

    it('broadcasts each done player and deals hands only once every member is done', async () => {
      const { members, initializations, game } = await concludeRound()
      expect(game.lastActivePhase).toBe('upgrade')
      const [first, second] = members
      const done = members.map(() => [] as unknown[])
      const dealt = members.map(() => [] as CardsDealt[])
      members.forEach((member, index) => {
        member.on('upgrade.playerDone', (payload) => done[index].push(payload))
        member.on('cards.dealt', (hand) => dealt[index].push(hand))
      })
      expect(await first.emitWithAck('upgrade.done', {})).toEqual({ outcome: 'ACCEPTED' })
      expect(await first.emitWithAck('upgrade.done', {})).toEqual({ outcome: 'ALREADY_DONE' })
      // Session acknowledgements fence each connection's earlier deliveries.
      for (const member of members) await getSnapshot(member)
      const firstDone = { gameId: game.id, playerId: initializations[0].assignment.playerId }
      expect(done).toEqual([[firstDone], [firstDone]])
      expect(dealt).toEqual([[], []])
      expect(game.lastActivePhase).toBe('upgrade')

      const hands = members.map((member) => new Promise<CardsDealt>((resolve) => member.once('cards.dealt', resolve)))
      expect(await second.emitWithAck('upgrade.done', {})).toEqual({ outcome: 'ACCEPTED' })
      const dealtHands = await Promise.all(hands)
      for (const [index, hand] of dealtHands.entries()) {
        expect(hand).toMatchObject({ gameId: game.id, playerId: initializations[index].assignment.playerId })
        expect(hand.cards).toHaveLength(HAND_SIZE)
        expect(done[index]).toEqual([firstDone, { gameId: game.id, playerId: initializations[1].assignment.playerId }])
      }
      expect(game.lastActivePhase).toBe('programming')
    })

    it('deals the remaining member a hand when the last member still upgrading leaves', async () => {
      const { members: [first, second], initializations, game } = await concludeRound()
      expect(await first.emitWithAck('upgrade.done', {})).toEqual({ outcome: 'ACCEPTED' })
      const hand = new Promise<CardsDealt>((resolve) => first.once('cards.dealt', resolve))
      expect(await second.emitWithAck('game.leave', {})).toEqual({ outcome: 'LEFT' })
      const dealt = await hand
      expect(dealt).toMatchObject({ gameId: game.id, playerId: initializations[0].assignment.playerId })
      expect(dealt.cards).toHaveLength(HAND_SIZE)
      expect(game.lastActivePhase).toBe('programming')
    })

    it('pauses the upgrade phase while a member is disconnected and resumes it when they return', async () => {
      const { members: [first, second], initializations, game } = await concludeRound()
      await disconnect(second)
      expect(game.paused).toBe(true)
      expect(await first.emitWithAck('upgrade.done', {})).toEqual({ outcome: 'GAME_PAUSED' })

      const returning = await connect('Second')
      expect((await getSnapshot(returning)).state).toMatchObject({ phase: 'UPGRADE', paused: false })
      const hands = [first, returning].map((member) => new Promise<CardsDealt>((resolve) => member.once('cards.dealt', resolve)))
      await finishUpgrade([first, returning])
      const dealt = await Promise.all(hands)
      expect(dealt.map(({ playerId }) => playerId)).toEqual(initializations.map(({ assignment }) => assignment.playerId))
      expect(game.lastActivePhase).toBe('programming')
    })
  })
  describe('adjourning', () => {
    function adjournProposalOf(state: { proposals?: readonly VoteProposal[] }) {
      return (state.proposals ?? []).find(({ action }) => action.kind === 'ADJOURN_GAME')
    }

    it('offers an adjourn vote needing every connected member', async () => {
      const { members: [first] } = await startGame(['First', 'Second', 'Third'])

      const proposal = adjournProposalOf((await getSnapshot(first)).state)

      expect(proposal).toMatchObject({ voters: [], votesRequired: 3 })
    })

    it('adjourns once everyone connected has voted, leaving the stored game resumable', async () => {
      const { members, initializations: [initial] } = await startGame(['First', 'Second'])
      const adjourned = members.map((member) =>
        new Promise<{ gameId: string }>((resolve) => member.once('game.adjourned', resolve)))
      const proposalId = adjournProposalOf((await getSnapshot(members[0])).state)!.proposalId

      for (const member of members) {
        expect(await member.emitWithAck('game.vote', { proposalId, inFavour: true })).toEqual({ outcome: 'ACCEPTED' })
      }

      for (const notice of adjourned) expect(await notice).toEqual({ gameId: initial.assignment.gameId })
      expect(gameRepository.markPlayerLeft).not.toHaveBeenCalled()
      expect(gameRepository.saveAbandoned).not.toHaveBeenCalled()
      expect(await members[0].emitWithAck('membership.get', {})).toMatchObject({ outcome: 'NO_MEMBERSHIP' })
    })
  })

  describe('disconnect voting', () => {
    function kicks(proposals: readonly VoteProposal[] | undefined) {
      return (proposals ?? []).filter(({ action }) => action.kind === 'KICK_DISCONNECTED_PLAYER')
    }

    async function openKickVote(target: Client, observer: Client) {
      const update = new Promise<VotesChanged>((resolve) => observer.once('game.votesChanged', resolve))
      await disconnect(target)
      const proposals = kicks((await update).proposals)
      expect(proposals).toHaveLength(1)
      return proposals[0].proposalId
    }

    it('counts repeated votes from the same player once and lets them be withdrawn', async () => {
      const { members: [target, voter], initializations: [, voterInit] } = await startGame(['Target', 'Voter', 'Observer'])
      const proposalId = await openKickVote(target, voter)
      expect(await voter.emitWithAck('game.vote', { proposalId, inFavour: true })).toEqual({ outcome: 'ACCEPTED' })
      expect(await voter.emitWithAck('game.vote', { proposalId, inFavour: true })).toEqual({ outcome: 'ACCEPTED' })
      expect(kicks((await getSnapshot(voter)).state.proposals))
        .toMatchObject([{ proposalId, voters: [voterInit.assignment.playerId], votesRequired: 2 }])

      expect(await voter.emitWithAck('game.vote', { proposalId, inFavour: false })).toEqual({ outcome: 'ACCEPTED' })
      expect(kicks((await getSnapshot(voter)).state.proposals))
        .toMatchObject([{ proposalId, voters: [], votesRequired: 2 }])
    })

    it('retains eligible votes and applies the new threshold when voters and nonvoters leave', async () => {
      const { members: [target, first, second, third, nonvoter], initializations: [initial, firstInit, secondInit, thirdInit] } =
        await startGame(['Target', 'First', 'Second', 'Third', 'Nonvoter', 'Observer'])
      const proposalId = await openKickVote(target, first)
      for (const voter of [first, second, third]) {
        expect(await voter.emitWithAck('game.vote', { proposalId, inFavour: true })).toEqual({ outcome: 'ACCEPTED' })
      }
      expect(kicks((await getSnapshot(first)).state.proposals)).toMatchObject([{
        proposalId,
        voters: [firstInit, secondInit, thirdInit].map(({ assignment }) => assignment.playerId),
        votesRequired: 4,
      }])

      expect(await third.emitWithAck('game.leave', {})).toEqual({ outcome: 'LEFT' })
      const afterThird = (await getSnapshot(first)).state
      expect(afterThird.paused).toBe(true)
      expect(kicks(afterThird.proposals)).toMatchObject([{
        proposalId, voters: [firstInit.assignment.playerId, secondInit.assignment.playerId], votesRequired: 3,
      }])

      expect(await nonvoter.emitWithAck('game.leave', {})).toEqual({ outcome: 'LEFT' })
      const { state } = await getSnapshot(first)
      expect(state.paused).toBe(false)
      expect(kicks(state.proposals)).toEqual([])
      expect(state.players.map(({ playerId }) => playerId)).not.toContain(initial.assignment.playerId)
    })

    it('closes the proposal when the target reconnects and rejects its old ID', async () => {
      const { members: [target, voter], initializations: [initial] } = await startGame(['Target', 'Voter', 'Observer'])
      const proposalId = await openKickVote(target, voter)
      expect(await voter.emitWithAck('game.vote', { proposalId, inFavour: true })).toEqual({ outcome: 'ACCEPTED' })
      const restored = await getSnapshot(await connect('Target'))
      expect(restored.assignment).toEqual(initial.assignment)
      expect(restored.state.paused).toBe(false)
      expect(kicks(restored.state.proposals)).toEqual([])
      expect(await voter.emitWithAck('game.vote', { proposalId, inFavour: true })).toEqual({ outcome: 'PROPOSAL_CLOSED' })
    })

    it('closes programming and pauses activation when a voter disconnects during a kick', async () => {
      const { members: [target, first, second], initializations: [, a, b] } = await startGame(['Target', 'First', 'Second'])
      expect(await first.emitWithAck('program.submit', submission(a))).toEqual({ outcome: 'ACCEPTED' })
      expect(await second.emitWithAck('program.submit', submission(b))).toEqual({ outcome: 'ACCEPTED' })
      const session = contexts.mock.results.at(-1)!.value as gameSessionModule.GameSession

      const proposalId = await openKickVote(target, first)
      expect(await first.emitWithAck('game.vote', { proposalId, inFavour: true })).toEqual({ outcome: 'ACCEPTED' })
      // The adapter discovers the invalid session during the deciding vote's departure broadcast.
      sessionStore.destroy(server.sockets.sockets.get(first.id!)!.data.sessionId)
      expect(await second.emitWithAck('game.vote', { proposalId, inFavour: true })).toEqual({ outcome: 'ACCEPTED' })
      expect(session.game.lastActivePhase).toBe('activation')
      expect(session.game.paused).toBe(true)

      expect(session.game.aborted).toBe(false)
      expect((await getSnapshot(second)).state).toMatchObject({
        phase: 'EXECUTING', paused: true, aborted: false, programmingTimer: { status: 'CLOSED' },
      })
    })
  })

  it('preserves assignments, hands and checkpoint progress while waiting for every disconnected member', async () => {
    const { members: [first, second, witness], initializations: [initial, other, observer] } = await startGame(['First', 'Second', 'Witness'])
    const game = currentGame()
    game.players[0].completeCheckpoint(1)
    const changed: PlayerConnectionChanged[] = []
    witness.on('game.playerConnectionChanged', (event) => changed.push(event))
    await disconnect(first)
    await disconnect(second)
    expect(game.paused).toBe(true)
    expect(await witness.emitWithAck('program.submit', submission(observer))).toEqual({ outcome: 'GAME_PAUSED' })
    const returnedFirst = await connect('First')
    const restoredFirst = await getSnapshot(returnedFirst)
    expect(restoredFirst.assignment).toEqual(initial.assignment)
    expect(restoredFirst.hand).toEqual(initial.hand)
    expect(restoredFirst.state.players[0].lastCheckpoint).toBe(1)
    expect(restoredFirst.state.paused).toBe(true)
    expect(await witness.emitWithAck('program.submit', submission(observer))).toEqual({ outcome: 'GAME_PAUSED' })
    const returnedSecond = await connect('Second')
    const restoredSecond = await getSnapshot(returnedSecond)
    expect(restoredSecond.assignment).toEqual(other.assignment)
    expect(restoredSecond.state.paused).toBe(false)
    await witness.emitWithAck('membership.get', {})
    expect(changed.map((event) => [event.connected, event.paused])).toEqual([[false, true], [false, true], [true, true], [true, false]])
    expect(await witness.emitWithAck('program.submit', submission(observer))).toEqual({ outcome: 'ACCEPTED' })
  })
  it('skips an action queued before disconnect and executes it once after reconnect', async () => {
    const createScheduler = actionSchedulerModule.createActionScheduler
    let scheduler: actionSchedulerModule.ActionScheduler | undefined
    vi.spyOn(actionSchedulerModule, 'createActionScheduler').mockImplementation((deps) => {
      scheduler = createScheduler(deps)
      return scheduler
    })
    const { members: [first, second] } = await startGame(['First', 'Second'])
    const game = currentGame()
    for (const player of game.players) game.submitProgram(player.id, player.hand.slice(0, 5).map((card) => card.id))
    for (let action = 0; action < 9; action++) resolveRobotAction(game)
    const execute = vi.spyOn(game, 'executeNextStep')
    const actions: unknown[] = []
    second.on('robot.actionResolved', (payload) => actions.push(payload))

    scheduler!.scheduleNextAction()
    // Disconnect synchronously so the game pauses before the queued callback runs.
    server.sockets.sockets.get(first.id!)!.disconnect(true)
    expect(game.paused).toBe(true)
    await new Promise<void>((resolve) => setImmediate(resolve))
    expect(execute).not.toHaveBeenCalled()
    expect(game.aborted).toBe(false)

    const upgrade = upgradeStarted([second])
    const returned = await connect('First')
    await getSnapshot(returned)
    await upgrade
    expect(game.lastActivePhase).toBe('upgrade')
    const hand = new Promise((resolve) => second.once('cards.dealt', resolve))
    await finishUpgrade([returned, second])
    await hand
    expect(execute.mock.results.filter(({ value }) => value?.type === 'robot')).toHaveLength(1)
    expect(actions).toHaveLength(1)
    expect(game.lastActivePhase).toBe('programming')
    expect(game.paused).toBe(false)
  })
  it('recovers a game socket and resumes without client session discovery', async () => {
    const { members: [first, second] } = await startGame(['First', 'Second'])
    const game = currentGame()
    await disconnect(first, true)
    expect(game.paused).toBe(true)
    const resumed = new Promise((resolve) => second.on('game.playerConnectionChanged', (event) => { if (event.connected) resolve(event) }))
    const connected = new Promise<void>((resolve) => first.once('connect', resolve))
    first.connect()
    await connected
    expect(first.recovered).toBe(true)
    expect(await resumed).toMatchObject({ connected: true, paused: false })
  })
  it('rejects stale recovery after another live connection has reclaimed the game membership', async () => {
    const { members: [first] } = await startGame(['First', 'Second'])
    await disconnect(first, true)
    const replacement = await connect('First')
    await getSnapshot(replacement)
    const rejected = new Promise<Error>((resolve) => first.once('connect_error', resolve))
    first.connect()
    expect((await rejected).message).toBe('USER_ALREADY_IN_GAME')
    expect((await getSnapshot(replacement)).state.paused).toBe(false)
  })
  it('rejects recovery when the reconnecting cookie belongs to a different session', async () => {
    const { members: [first] } = await startGame(['First', 'Second'])
    const game = currentGame()
    await disconnect(first, true)
    expect(game.paused).toBe(true)
    first.io.opts.extraHeaders = authCookieHeader(sessionStore, 'different-subject')
    const rejected = new Promise<Error>((resolve) => first.once('connect_error', resolve))
    first.connect()
    expect((await rejected).message).toBe('SESSION_MISMATCH')
    expect(game.paused).toBe(true)
  })
  it('rejects a recovery attempt and withholds buffered updates once the backing session was destroyed while disconnected', async () => {
    const { client: first, sessionId } = await connectWithSessionId('First')
    const second = await connect('Second')
    const created = await first.emitWithAck('lobby.create', { mapId: TEST_MAP_ID })
    if (created.outcome !== 'LOBBY_JOINED') throw new Error(created.outcome)
    await second.emitWithAck('lobby.join', { lobbyId: created.lobby.lobbyId })
    await disconnect(first, true)
    sessionStore.destroy(sessionId)
    const third = await connect('Third')
    await third.emitWithAck('lobby.join', { lobbyId: created.lobby.lobbyId })
    const rejected = new Promise<Error>((resolve) => first.once('connect_error', resolve))
    const receivedUpdate = vi.fn()
    first.once('lobby.updated', receivedUpdate)
    first.connect()
    expect((await rejected).message).toBe('UNAUTHENTICATED')
    expect(receivedUpdate).not.toHaveBeenCalled()
  })
  it('drops a still-connected member and withholds further broadcasts once their session is destroyed', async () => {
    const { client: first, sessionId } = await connectWithSessionId('First')
    const second = await connect('Second')
    const created = await second.emitWithAck('lobby.create', { mapId: TEST_MAP_ID })
    if (created.outcome !== 'LOBBY_JOINED') throw new Error(created.outcome)
    await first.emitWithAck('lobby.join', { lobbyId: created.lobby.lobbyId })
    sessionStore.destroy(sessionId)
    const firstReceivedStart = vi.fn()
    first.once('game.started', firstReceivedStart)
    const disconnected = new Promise<void>((resolve) => first.once('disconnect', () => resolve()))
    const started = new Promise((resolve) => second.once('game.started', resolve))
    expect((await second.emitWithAck('lobby.start', {})).outcome).toBe('STARTED')
    await started
    await disconnected
    expect(firstReceivedStart).not.toHaveBeenCalled()
  })
  it('rejects a command from a still-connected socket once its session is destroyed and disconnects it', async () => {
    const { client: first, sessionId } = await connectWithSessionId('First')
    sessionStore.destroy(sessionId)
    const disconnected = new Promise<void>((resolve) => first.once('disconnect', () => resolve()))
    await expect(first.timeout(500).emitWithAck('lobby.create', { mapId: TEST_MAP_ID })).rejects.toThrow()
    await disconnected
  })
  it('rejects a command from a still-connected socket once its session naturally expires and disconnects it', async () => {
    const { client: first, sessionId } = await connectWithSessionId('First', 0.05)
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(sessionStore.get(sessionId)).toBeUndefined()
    const disconnected = new Promise<void>((resolve) => first.once('disconnect', () => resolve()))
    await expect(first.timeout(500).emitWithAck('lobby.create', { mapId: TEST_MAP_ID })).rejects.toThrow()
    await disconnected
  })
  it('drops a still-connected member and withholds further broadcasts once their session naturally expires', async () => {
    const { client: first, sessionId } = await connectWithSessionId('First', 0.05)
    const second = await connect('Second')
    const created = await second.emitWithAck('lobby.create', { mapId: TEST_MAP_ID })
    if (created.outcome !== 'LOBBY_JOINED') throw new Error(created.outcome)
    await first.emitWithAck('lobby.join', { lobbyId: created.lobby.lobbyId })
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(sessionStore.get(sessionId)).toBeUndefined()
    const firstReceivedStart = vi.fn()
    first.once('game.started', firstReceivedStart)
    const disconnected = new Promise<void>((resolve) => first.once('disconnect', () => resolve()))
    const started = new Promise((resolve) => second.once('game.started', resolve))
    expect((await second.emitWithAck('lobby.start', {})).outcome).toBe('STARTED')
    await started
    await disconnected
    expect(firstReceivedStart).not.toHaveBeenCalled()
  })
  it('aborts the game when a reconnect snapshot fails', async () => {
    const { members: [first], initializations: [initial] } = await startGame(['First'])
    const game = currentGame()
    game.submitProgram(initial.assignment.playerId, submission(initial).cardIds)._unsafeUnwrap()
    await disconnect(first)
    const replacement = await connect('First')
    vi.spyOn(game.board, 'getTile').mockImplementation(() => { throw new Error('Snapshot failed') })
    expect(await replacement.emitWithAck('membership.get', {})).toEqual({ outcome: 'INTERNAL_ERROR' })
    expect(game.aborted).toBe(true)
    expect(sessionRooms(server.sockets.sockets.get(replacement.id!)!)).toEqual(new Set([replacement.id]))
  })
  it('announces the winner instead of dealing hands when a departure completes the final checkpoint', async () => {
    // Four cancelling turns leave both robots facing north and in place, so nobody
    // moves until register 4, when the leading robot steps onto checkpoint 2 at (8,9).
    stageNextGame({
      startTiles: [[8, 10], [8, 11]],
      deck: [
        'TURN_LEFT', 'TURN_RIGHT', 'TURN_LEFT', 'TURN_RIGHT',
        'MOVE_1',
        'TURN_LEFT', 'TURN_RIGHT', 'TURN_LEFT', 'TURN_RIGHT',
      ],
    })
    const { members: [remaining, leaving] } = await startGame(['First', 'Second'])
    const game = currentGame()
    const [player] = game.players
    player.completeCheckpoint(1)
    for (const each of game.players) game.submitProgram(each.id, each.hand.slice(0, 5).map((card) => card.id))
    // (8,10) is closer to the antenna than (8,11), so the winner acts first in every
    // register; after nine of the ten actions only the other robot's last one is pending.
    for (let action = 0; action < 9; action++) resolveRobotAction(game)

    const events: string[] = []
    remaining.onAny((name) => { if (['game.playerLeft', 'environment.stepResolved', 'game.won', 'cards.dealt'].includes(name)) events.push(name) })
    const progress = new Promise<EnvironmentStepResolved>((resolve) => remaining.on('environment.stepResolved', (step) => {
      if (step.kind === 'CHECKPOINTS') resolve(step)
    }))
    const won = new Promise<GameWon>((resolve) => remaining.once('game.won', resolve))
    await leaving.emitWithAck('game.leave', {})
    expect((await progress).checkpointProgress).toEqual([{ playerId: player.id, lastCheckpoint: 2 }])
    expect(await won).toEqual({ gameId: game.id, playerId: player.id, username: 'First' })
    await getSnapshot(remaining)
    expect(events).toEqual(['game.playerLeft', 'environment.stepResolved', 'game.won'])
  })

  it('announces the winner after the final checkpoint and ends the game', async () => {
    // One tile south of checkpoint 2 at (8,9), facing north, so a MOVE_1 wins.
    stageNextGame({ startTiles: [[8, 10]] })
    const { members: [client], initializations: [initial] } = await startGame(['First'])
    const game = currentGame()
    const player = game.players[0]
    player.completeCheckpoint(1)
    const events: string[] = []
    client.onAny((name) => { if (name !== 'program.timerChanged') events.push(name) })
    const won = new Promise<GameWon>((resolve) => client.once('game.won', resolve))

    expect(await client.emitWithAck('program.submit', submission(initial))).toEqual({ outcome: 'ACCEPTED' })

    expect(await won).toEqual({ gameId: game.id, playerId: player.id, username: 'First' })
    const snapshot = await getSnapshot(client)
    expect(events).toEqual([
      'program.finalized', 'game.registersChanged', 'program.submitted',
      'robot.actionResolved', 'environment.stepResolved', 'game.won',
    ])
    expect(snapshot.state.winner).toEqual({ playerId: player.id, username: 'First' })
    expect(snapshot.state.phase).toBe('EXECUTING')
    expect(await client.emitWithAck('program.submit', submission(initial))).toEqual({ outcome: 'GAME_FINISHED' })
  })

  it("keeps the winner's username in snapshots after the winner has left", async () => {
    stageNextGame({ startTiles: [[8, 10], [7, 10]] })
    const { members: [first, second], initializations } = await startGame(['First', 'Second'])
    const game = currentGame()
    const player = game.players[0]
    player.completeCheckpoint(1)
    const won = new Promise<GameWon>((resolve) => second.once('game.won', resolve))
    for (const [index, client] of [first, second].entries()) {
      expect(await client.emitWithAck('program.submit', submission(initializations[index]))).toEqual({ outcome: 'ACCEPTED' })
    }
    expect(await won).toEqual({ gameId: game.id, playerId: player.id, username: 'First' })
    await first.emitWithAck('game.leave', {})
    const snapshot = await getSnapshot(second)
    expect(snapshot.state.players.map(({ username }) => username)).toEqual(['Second'])
    expect(snapshot.state.winner).toEqual({ playerId: player.id, username: 'First' })
  })

  it('ignores commands without acknowledgements', async () => {
    const client = await connect('Abid')
    const emit = client.emit.bind(client) as (event: string, payload: unknown) => void
    emit('lobby.create', {})
    emit('program.submit', {})
    emit('game.updateRegisters', {})
    expect(await client.emitWithAck('membership.get', {})).toEqual({ outcome: 'NO_MEMBERSHIP', user: { userId: 'Abid', username: 'Abid' } })
    expect(contexts.mock.results).toHaveLength(0)
  })
  it('aborts the game permanently on an unexpected execution failure, still tells (re)joining members, and still allows leaving', async () => {
    const { members: [first, second], initializations: [initial, other] } = await startGame(['First', 'Second'])
    const game = currentGame()

    const aborted = new Promise((resolve) => first.once('game.aborted', resolve))
    vi.spyOn(game, 'executeNextStep').mockImplementationOnce(() => { throw new Error('boom') })
    await first.timeout(1000).emitWithAck('program.submit', submission(initial))
    await second.timeout(1000).emitWithAck('program.submit', submission(other))
    await aborted

    expect(game.aborted).toBe(true)
    expect((await getSnapshot(first)).state.aborted).toBe(true)
    expect(await first.timeout(1000).emitWithAck('program.submit', submission(initial)))
      .toMatchObject({ outcome: 'GAME_ABORTED' })
    expect(await first.timeout(1000).emitWithAck('game.leave', {}))
      .toEqual({ outcome: 'LEFT' })
  })

  describe('pit results over Socket.IO', () => {
    it('holds activation for the reboot owner, restores the decision on reconnect, and uses the chosen facing', async () => {
      stageNextGame({ startTiles: [[13, 1], [13, 3]], layout: TEST_MAP_LAYOUT })
      const { members: [blocker, faller], initializations: [first, second] } = await startGame(['Blocker', 'Faller'], TEST_MAP_ID)
      const game = currentGame()
      for (const { robot } of game.players) robot.turn(2)
      const actions: RobotActionResolved[] = []
      blocker.on('robot.actionResolved', (action) => actions.push(action))
      const otherDamageCounts = vi.fn()
      blocker.on('cards.damageChanged', otherDamageCounts)
      const pending = new Promise<Parameters<ServerToClientEvents['game.decisionsChanged']>[0]>((resolve) =>
        blocker.once('game.decisionsChanged', resolve))
      await blocker.emitWithAck('program.submit', submission(first))
      await faller.emitWithAck('program.submit', submission(second))

      const { rebootDecision: choice, decisionPlayerId } = await pending
      expect(decisionPlayerId).toBe(second.assignment.playerId)
      expect(choice).toMatchObject({
        robotId: second.assignment.robotId,
        orientation: 'SOUTH', registerIndex: 0, fellAt: { x: 13, y: 4 },
      })
      if (!choice) throw new Error('Expected reboot choice')
      const answer = { groupId: choice.id, answers: [{ decisionId: choice.id, option: 'WEST' }] }
      expect(await blocker.emitWithAck('game.submitDecisions', answer)).toEqual({ outcome: 'INVALID_DECISIONS' })
      expect(await raw(faller, 'game.submitDecisions', { ...answer, answers: [{ decisionId: choice.id, option: 'LEFT' }] })).toEqual({ outcome: 'INVALID_DECISIONS' })
      expect((await getSnapshot(blocker)).state.robots.map((robot) => robot.position.coordinate))
        .toEqual([{ x: 13, y: 2 }, { x: 13, y: 3 }])
      expect(actions).toHaveLength(1)
      expect(otherDamageCounts).not.toHaveBeenCalled()

      await disconnect(faller)
      expect((await getSnapshot(blocker)).state.paused).toBe(true)
      const reconnected = await connect('Faller')
      const restored = await getSnapshot(reconnected)
      expect(restored.state.rebootDecision).toEqual(choice)
      expect(restored.decisionGroup?.decisions).toEqual([choice])
      expect(restored.damageCounts).toEqual({ drawPile: 0, discardPile: 2 })
      expect(restored.state.paused).toBe(false)
      const completed = new Promise<Parameters<ServerToClientEvents['game.decisionsChanged']>[0]>((resolve) =>
        blocker.once('game.decisionsChanged', resolve))
      expect(await reconnected.emitWithAck('game.submitDecisions', answer)).toEqual({ outcome: 'ACCEPTED' })
      expect(await completed).toMatchObject({
        decisionPlayerId: null,
        completedReboot: {
          robotId: second.assignment.robotId, landedAt: { x: 13, y: 2 }, orientation: 'WEST',
          clearance: {
            robotId: first.assignment.robotId,
            to: { coordinate: { x: 12, y: 2 }, orientation: 'SOUTH' },
          },
        },
      })
      expect(await reconnected.emitWithAck('game.submitDecisions', answer)).toEqual({ outcome: 'INVALID_DECISIONS' })
      expect(actions[1]?.position).toEqual({ coordinate: { x: 13, y: 2 }, orientation: 'WEST' })
    })

    it('broadcasts a push and its rebooted robot to every client in one action', async () => {
      const column = 15
      const pitY = 9
      // Distance from the antenna (10,0) is monotonic in y for a fixed x, so the
      // topmost robot always has priority. The dealt MOVE_1 card moves it 1 step.
      stageNextGame({ startTiles: [[column, pitY - 2], [column, pitY - 1]], layout: TEST_MAP_LAYOUT })
      const { members: sockets, initializations } = await startGame(['Pusher', 'Falling'], TEST_MAP_ID)
      const members = sockets.map((client, index) => ({ client, joined: initializations[index] }))
      const game = currentGame()
      const robotIds = members.map(({ joined }) => joined.assignment.robotId)
      game.players[0].robot.turn(2) // NORTH -> SOUTH, facing the pit
      game.players[1].robot.turn(3) // NORTH -> EAST
      const starts: RobotActionResolved[] = []
      sockets[0].on('game.decisionsChanged', ({ startedAction }) => {
        if (startedAction && !('kind' in startedAction)) starts.push(startedAction)
      })
      const actions: RobotActionResolved[][] = members.map(() => [])
      members.forEach(({ client, joined }, index) => {
        keepRebootFacing(client, joined)
        client.on('robot.actionResolved', (action) => actions[index].push(action))
      })
      const upgrade = upgradeStarted(sockets)
      for (const { client, joined } of members) {
        expect(await client.timeout(1000).emitWithAck('program.submit', submission(joined))).toEqual({ outcome: 'ACCEPTED' })
      }
      await upgrade
      const hands = members.map(({ client }) => new Promise<CardsDealt>((resolve) => client.once('cards.dealt', resolve)))
      await finishUpgrade(sockets)
      await Promise.all(hands)

      expect(starts[0]).toMatchObject({
        robotId: robotIds[0], instruction: 'MOVE_1', registerIndex: 0, reboots: [],
        position: { coordinate: { x: 15, y: 8 }, orientation: 'SOUTH' },
      })
      expect(actions[0][0]).toEqual({
        gameId: game.id, registerIndex: 0, robotId: robotIds[0], instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1',
        playerId: initializations[0].assignment.playerId,
        position: { coordinate: { x: column, y: pitY - 1 }, orientation: 'SOUTH' },
        pushedRobots: [
          // (10,10) is the reboot tile closest to the pit at (15,9).
          { robotId: robotIds[1], position: { coordinate: { x: 10, y: 10 }, orientation: 'EAST' } },
        ],
        reboots: [{ robotId: robotIds[1], fellAt: { x: column, y: pitY }, landedAt: { x: 10, y: 10 }, orientation: 'EAST' }],
        rebootsStaged: true,
      })
      // A cancelled robot sits out the rest of the round: the pushed robot never acts, and
      // the pusher drives into the same pit in register 1 and then stops acting too.
      const registersOf = (robotId: string) =>
        actions[0].filter((action) => action.robotId === robotId).map((action) => action.registerIndex)
      expect(registersOf(robotIds[0])).toEqual([0, 1])
      expect(registersOf(robotIds[1])).toEqual([])
      expect(actions[0].find((action) => action.robotId === robotIds[0] && action.registerIndex === 1)?.reboots)
        .toMatchObject([{
          robotId: robotIds[0], fellAt: { x: column, y: pitY }, landedAt: { x: 10, y: 10 }, orientation: 'SOUTH',
          clearance: { robotId: robotIds[1], to: { coordinate: { x: 9, y: 10 }, orientation: 'EAST' } },
        }])
      expect(actions[0]).toHaveLength(2)
      expect(actions[1]).toEqual(actions[0])
    })

    it('broadcasts rebooted positions before progress and hands and restores them on rejoining', async () => {
      // (3,2) is one tile north of the pit at (3,3).
      stageNextGame({
        startTiles: [[3, 2]], layout: TEST_MAP_LAYOUT,
        deck: ['MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1', 'MOVE_1'],
      })
      const { members: [client], initializations: [initial] } = await startGame(['First'], TEST_MAP_ID)
      keepRebootFacing(client, initial)
      expect(initial.state.board.tiles.find((tile) => tile.type === 'PIT'))
        .toEqual({ position: { x: 3, y: 3 }, type: 'PIT' })
      const game = currentGame()
      const outsider = await connect('Login only')
      const outsideEvents = vi.fn()
      outsider.onAny(outsideEvents)
      const actions: RobotActionResolved[] = []
      const progress: EnvironmentStepResolved[] = []
      const events: string[] = []
      // Only changed environment steps are broadcast.
      client.onAny((name) => { if (name !== 'program.timerChanged' && name !== 'player.checkpointProgress') events.push(name) })
      client.on('robot.actionResolved', (action) => actions.push(action))
      client.on('environment.stepResolved', (payload) => progress.push(payload))
      const upgrade = upgradeStarted([client])

      const damage = new Promise<Parameters<ServerToClientEvents['cards.damageChanged']>[0]>((resolve) =>
        client.once('cards.damageChanged', resolve))

      const robotId = initial.assignment.robotId
      game.players[0].robot.turn(2) // NORTH -> SOUTH, facing the pit

      expect(await client.timeout(1000).emitWithAck('program.submit', submission(initial)))
        .toEqual({ outcome: 'ACCEPTED' })
      expect(await damage).toEqual({ gameId: game.id, drawPile: 0, discardPile: 2 })
      await upgrade
      expect(game.lastActivePhase).toBe('upgrade')
      const hand = new Promise<CardsDealt>((resolve) => client.once('cards.dealt', resolve))
      const redealtDamage = new Promise<Parameters<ServerToClientEvents['cards.damageChanged']>[0]>((resolve) =>
        client.once('cards.damageChanged', resolve))
      await finishUpgrade([client])
      const dealtHand = await hand
      expect(dealtHand).toMatchObject({ gameId: game.id, playerId: initial.assignment.playerId })
      expect(dealtHand.cards.filter(({ instruction }) => instruction === 'SPAM')).toHaveLength(2)
      expect(await redealtDamage).toEqual({ gameId: game.id, drawPile: 0, discardPile: 0 })
      expect(actions[0]).toEqual({
        gameId: game.id, registerIndex: 0, robotId, playerId: initial.assignment.playerId,
        pushedRobots: [], instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1',
        // (2,6) is the reboot tile closest to the pit at (3,3).
        position: { coordinate: { x: 2, y: 6 }, orientation: 'SOUTH' },
        reboots: [{ robotId, fellAt: { x: 3, y: 3 }, landedAt: { x: 2, y: 6 }, orientation: 'SOUTH' }],
        rebootsStaged: true,
      })
      // Falling in register 0 cancels the only robot, so the round ends after one action.
      expect(actions).toHaveLength(1)
      expect(progress.flatMap((step) => step.checkpointProgress ?? [])).toEqual([])
      expect(events).toEqual([
        'program.finalized', 'game.registersChanged', 'program.submitted',
        'cards.damageChanged', 'game.decisionsChanged', 'game.decisionsChanged',
        'robot.actionResolved', 'upgrade.started', 'upgrade.shopChanged', 'upgrade.playerDone', 'cards.dealt', 'cards.damageChanged',
      ])
      const snapshot = await getSnapshot(client)
      expect(snapshot.outcome).toBe('JOINED')
      expect(snapshot.state.phase).toBe('PROGRAMMING')
      expect(snapshot.state.robots).toEqual([{
        robotId: initial.assignment.robotId, playerId: initial.assignment.playerId,
        robotDesignId: initial.state.robots[0].robotDesignId,
        colour: initial.state.robots[0].colour,
        position: actions[0].position,
      }])
      await outsider.timeout(1000).emitWithAck('membership.get', {})
      expect(outsideEvents).not.toHaveBeenCalled()

      await disconnect(client)
      const restored = await getSnapshot(await connect('First'))
      expect(restored.assignment).toEqual(initial.assignment)
      expect(restored.hand).toEqual(dealtHand.cards)
      expect(restored.damageCounts).toEqual(snapshot.damageCounts)
      expect(restored.state.robots).toEqual(snapshot.state.robots)
      expect(restored.state.paused).toBe(false)
    })

    it('broadcasts pad clearance and the respawn to every member when the closest pad is taken', async () => {
      // Two robots fall into the pit at (3,3) in register 0, the dealt MOVE_1 carrying
      // each one step. (3,2) is 9 from the antenna at (10,0) and (2,3) is 11, so the
      // first faller claims (2,6), then the second faller moves it east to clear the pad.
      // (10,13) is 13 away, so the third robot acts last.
      stageNextGame({ startTiles: [[3, 2], [2, 3], [10, 13]], layout: TEST_MAP_LAYOUT })
      const { members: sockets, initializations } = await startGame(['First', 'Second', 'Third'], TEST_MAP_ID)
      const members = sockets.map((client, index) => ({ client, joined: initializations[index] }))
      const game = currentGame()
      const robotIds = members.map(({ joined }) => joined.assignment.robotId)
      game.players[0].robot.turn(2) // NORTH -> SOUTH, facing the pit
      game.players[1].robot.turn(3) // NORTH -> EAST, also facing the pit
      const actions: RobotActionResolved[][] = members.map(() => [])
      const dealt: CardsDealt[][] = members.map(() => [])
      for (const [index, { client, joined }] of members.entries()) {
        await getSnapshot(client)
        keepRebootFacing(client, joined)
        client.on('robot.actionResolved', (action) => actions[index].push(action))
        client.on('cards.dealt', (hand) => dealt[index].push(hand))
      }
      const upgrade = upgradeStarted(sockets)
      for (const { client, joined } of members) {
        expect(await client.timeout(1000).emitWithAck('program.submit', submission(joined))).toEqual({ outcome: 'ACCEPTED' })
      }
      await upgrade
      const hands = members.map(({ client }) => new Promise<CardsDealt>((resolve) => client.once('cards.dealt', resolve)))
      await finishUpgrade(sockets)

      const dealtHands = await Promise.all(hands)
      for (const [index, { joined }] of members.entries()) {
        expect(dealtHands[index]).toMatchObject({ gameId: game.id, playerId: joined.assignment.playerId })
        expect(dealtHands[index].cards).toHaveLength(HAND_SIZE)
      }
      // Both robots that fall in register 0 sit out the rest of the round.
      expect(actions[0]).toHaveLength(7)
      expect(actions[1]).toEqual(actions[0])
      expect(actions[2]).toEqual(actions[0])
      expect(actions[0][0]).toEqual({
        gameId: game.id, registerIndex: 0, robotId: robotIds[0], instruction: 'MOVE_1', resolvedInstruction: 'MOVE_1',
        playerId: initializations[0].assignment.playerId,
        pushedRobots: [],
        position: { coordinate: { x: 2, y: 6 }, orientation: 'SOUTH' },
        reboots: [{ robotId: robotIds[0], fellAt: { x: 3, y: 3 }, landedAt: { x: 2, y: 6 }, orientation: 'SOUTH' }],
        rebootsStaged: true,
      })
      expect(actions[0][1]).toMatchObject({
        registerIndex: 0, robotId: robotIds[1],
        position: { coordinate: { x: 2, y: 6 }, orientation: 'EAST' },
        pushedRobots: [{ robotId: robotIds[0], position: { coordinate: { x: 3, y: 6 }, orientation: 'SOUTH' } }],
        reboots: [{
          robotId: robotIds[1], fellAt: { x: 3, y: 3 }, landedAt: { x: 2, y: 6 }, orientation: 'EAST',
          clearance: {
            robotId: robotIds[0],
            from: { coordinate: { x: 2, y: 6 }, orientation: 'SOUTH' },
            to: { coordinate: { x: 3, y: 6 }, orientation: 'SOUTH' },
          },
        }],
      })
      expect(actions[0].slice(0, 3).map((action) => action.robotId)).toEqual([robotIds[0], robotIds[1], robotIds[2]])
      expect(actions[0].slice(3).map((action) => action.robotId)).toEqual(Array(4).fill(robotIds[2]))
      expect(actions[0].filter((action) => action.robotId === robotIds[0])).toHaveLength(1)
      expect(actions[0].filter((action) => action.robotId === robotIds[1])).toHaveLength(1)
      for (const [index, { client, joined }] of members.entries()) {
        const snapshot = await getSnapshot(client)
        expect(snapshot.outcome).toBe('JOINED')
        expect(snapshot.state.robots.map((robot) => robot.robotId).sort()).toEqual(
          members.map(({ joined }) => joined.assignment.robotId).sort()
        )
        expect(new Set(snapshot.state.robots.map(({ position }) =>
          `${position.coordinate.x},${position.coordinate.y}`)).size).toBe(3)
        expect(dealt[index]).toEqual([{
          gameId: game.id, playerId: joined.assignment.playerId, cards: expect.arrayContaining([...dealtHands[index].cards]),
        }])
      }
    })
  })
})
