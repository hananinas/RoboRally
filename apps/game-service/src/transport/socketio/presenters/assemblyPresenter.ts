import type { AssemblyView } from '@robo-rally/game-events'
import type { AssemblySession } from '@/transport/socketio/AssemblySession'

export function presentAssembly(assemblySession: AssemblySession): AssemblyView {
  const { storedGame, map } = assemblySession
  return {
    gameId: storedGame.id,
    name: storedGame.name,
    map: { id: map.id, name: map.name },
    roundCount: storedGame.completedRounds,
    checkpointCount: map.board.checkpointCount,
    ownerUserId: assemblySession.ownerUserId,
    seats: storedGame.seats.map((seat) => ({
      userId: seat.userId,
      username: seat.username,
      robotDesignId: seat.robotDesignId,
      colorHex: seat.colorHex,
      lastCheckpoint: seat.player.lastCheckpoint,
      connected: assemblySession.isConnected(seat.userId),
    })),
  }
}
