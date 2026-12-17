/*
 * Author: Malte Janssen - s254294
 */

import type { AssemblyView } from '@robo-rally/game-events'
import type { AssemblySession } from '@/application/assembly/AssemblySession'

export function presentAssembly(assemblySession: AssemblySession): AssemblyView {
  const { storedGame, map } = assemblySession
  return {
    gameId: storedGame.id,
    name: storedGame.name,
    mapId: map.id,
    roundCount: storedGame.completedRounds,
    ownerUserId: assemblySession.ownerUserId,
    seats: storedGame.seats.map((seat) => ({
      userId: seat.userId,
      username: seat.username,
      robotDesignId: seat.robotDesignId,
      colorHex: seat.colorHex,
      lastCheckpoint: seat.player.lastCheckpoint,
      presence: assemblySession.presenceOf(seat.userId),
    })),
  }
}
