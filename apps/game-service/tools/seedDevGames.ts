import { UpgradeShop } from '@/domain/game/UpgradeShop'
import { randomUUID } from 'node:crypto'
import { HAND_SIZE } from '@/domain/game/Deck'
import { DECK_INSTRUCTIONS } from '@/domain/game/deckComposition'
import { openDatabase } from '@/infra/database'
import { createGameRepository, type StoredGame, type StoredSeat } from '@/infra/GameRepository'

const KRATOS_ADMIN_URL = process.env.KRATOS_ADMIN_URL ?? 'http://127.0.0.1:4434'
const DATA_DIR = process.env.GAME_DATA_DIR ?? 'data'
const PLAYED_LAST_ROUND = 5

const UNFINISHED_NAMES = [
  'Friday night', 'Late shift', 'Rust and sparks', 'The long way round',
  'Gear grind', 'Conveyor roulette', 'Antenna trouble', 'Last one standing',
] as const

const PAST_GAMES = [
  { name: 'Tuesday rematch', ending: 'won-by-first' },
  { name: 'Lunch break', ending: 'won-by-second' },
  { name: 'Power cut', ending: 'aborted' },
  { name: 'Monday night', ending: 'abandoned' },
] as const

function seededGameId(index: number): string {
  return `5eed0000-0000-4000-8000-${String(index).padStart(12, '0')}`
}

type Identity = Readonly<{ id: string; traits: Readonly<{ username?: string }> }>
type Member = Readonly<{ userId: string; username: string }>

async function devMembers(): Promise<readonly Member[]> {
  const response = await fetch(`${KRATOS_ADMIN_URL}/identities?per_page=250`)
    .catch(() => { throw new Error(`No Kratos at ${KRATOS_ADMIN_URL}: start the dev stack before seeding`) })
  if (!response.ok) throw new Error(`Kratos answered ${response.status} for the identity list`)
  const identities = await response.json() as readonly Identity[]
  return identities
    .filter((identity) => identity.traits.username !== undefined)
    .map((identity) => ({ userId: identity.id, username: identity.traits.username! }))
}

function seatFor(
  game: number, index: number, member: Member, start: readonly [number, number],
  colorHex: string, robotDesignId: string, lastCheckpoint: number,
): StoredSeat {
  const playerId = `5eed0000-0000-4000-9000-${String(game).padStart(8, '0')}${String(index).padStart(4, '0')}`
  const deck = DECK_INSTRUCTIONS.map((instruction) => ({ id: randomUUID(), instruction }))
  return {
    userId: member.userId,
    username: member.username,
    colorHex,
    robotDesignId,
    player: {
      playerId,
      position: { x: start[0], y: start[1] },
      orientation: 'NORTH',
      lastCheckpoint,
      upgrades: [],
      energy: 5,
      hand: deck.slice(0, HAND_SIZE),
      deck: {
        discardPile: deck.slice(HAND_SIZE, HAND_SIZE + PLAYED_LAST_ROUND),
        drawPile: deck.slice(HAND_SIZE + PLAYED_LAST_ROUND),
      },
    },
  }
}

function forget(database: ReturnType<typeof openDatabase>, gameCount: number): void {
  const ids = Array.from({ length: gameCount }, (_, index) => seededGameId(index))
  const holes = ids.map(() => '?').join(', ')
  database.prepare(`DELETE FROM card WHERE player_id IN (SELECT player_id FROM seat WHERE game_id IN (${holes}))`).run(...ids)
  database.prepare(`DELETE FROM energy_cube WHERE game_id IN (${holes})`).run(...ids)
  database.prepare(`UPDATE game SET winner_player_id = NULL WHERE id IN (${holes})`).run(...ids)
  database.prepare(`DELETE FROM seat WHERE game_id IN (${holes})`).run(...ids)
  database.prepare(`DELETE FROM game WHERE id IN (${holes})`).run(...ids)
}

async function seed(): Promise<void> {
  const members = await devMembers()
  if (members.length === 0) throw new Error('Kratos holds no identities to seat')

  const database = openDatabase(DATA_DIR)
  try {
    const map = database.prepare('SELECT id, layout FROM map WHERE retired_at IS NULL LIMIT 1')
      .get() as { id: string; layout: string } | undefined
    const colors = database.prepare('SELECT hex FROM color WHERE retired_at IS NULL').all() as { hex: string }[]
    const designs = database.prepare('SELECT id FROM robot_design WHERE retired_at IS NULL').all() as { id: string }[]
    if (map === undefined || colors.length === 0 || designs.length === 0) {
      throw new Error('Run the migrations before seeding: no map, colour or robot design is stored')
    }
    const layout = JSON.parse(map.layout) as {
      startTiles: readonly (readonly [number, number])[]
      checkpoints: readonly unknown[]
      energySpaces?: readonly (readonly [number, number])[]
    }
    const starts = layout.startTiles
    const checkpointCount = layout.checkpoints.length
    const checkpointFor = (index: number, winner: number | null) => index === winner
      ? checkpointCount
      : Math.max(0, checkpointCount - 1 - (index % Math.max(1, checkpointCount)))

    const seatCount = Math.min(starts.length, members.length)
    if (seatCount === 0) throw new Error('The stored map offers no start tiles to seat anyone on')
    const build = (game: number, from: number, name: string, rounds: number, winner: number | null): StoredGame => ({
      id: seededGameId(game),
      name,
      mapId: map.id,
      completedRounds: rounds,
      seats: Array.from({ length: seatCount }, (_, index) => seatFor(
        game, index, members[(from + index) % members.length]!, starts[index]!,
        colors[index % colors.length]!.hex, designs[index % designs.length]!.id,
        checkpointFor(index, winner),
      )),
      upgradeShop: UpgradeShop.withFullDeck().snapshot,
      energyCubes: (layout.energySpaces ?? []).map(([x, y]) => ({ x, y })),
    })

    forget(database, members.length + PAST_GAMES.length)
    const repository = createGameRepository(database)

    members.forEach((_, index) => {
      repository.saveRound(build(index, index, UNFINISHED_NAMES[index % UNFINISHED_NAMES.length]!, 2 + index, null))
    })

    PAST_GAMES.forEach(({ name, ending }, index) => {
      const game = members.length + index
      const declared = ending === 'won-by-first' ? 0 : ending === 'won-by-second' ? 1 : null
      const winner = declared === null ? null : Math.min(declared, seatCount - 1)
      const past = build(game, index, name, 3 + index * 2, winner)
      if (winner === null) {
        repository.saveRound(past)
        if (ending === 'aborted') repository.saveAborted(past.id)
        else repository.saveAbandoned(past.id)
        return
      }
      repository.saveFinished(past, past.seats[winner]!.player.playerId)
      const departed = past.seats.findLast((_, seat) => seat !== winner)
      if (ending === 'won-by-second' && departed) {
        repository.markPlayerLeft(past.id, departed.player.playerId)
      }
    })

    console.log(`Seeded ${members.length} unfinished and ${PAST_GAMES.length} past games of ${seatCount} players for ${members.length} dev users`)
  } finally {
    database.close()
  }
}

try {
  await seed()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
