import type { Publish } from '@/transport/socketio/events'
import type { GameSocketServer } from '@/transport/socketio/gameServer'
import { presentAssembly } from '@/transport/socketio/presenters/assemblyPresenter'
import { presentLobby } from '@/transport/socketio/presenters/lobbyPresenter'
import { assemblyRoom, lobbyRoom, publicRoom, userRoom } from '@/transport/socketio/rooms'

export function createSessionBridge(io: GameSocketServer): Publish {
  return (event) => {
    const { kind } = event
    switch (kind) {
      case 'lobbyChanged': {
        const audience = io.to(lobbyRoom(event.session.lobbyId))
        const lobby = presentLobby(event.session)
        if (event.exceptConnectionId === undefined) audience.emit('lobby.updated', { lobby })
        else audience.except(event.exceptConnectionId).emit('lobby.updated', { lobby })
        return
      }
      case 'assemblyChanged': {
        const payload = { assembly: presentAssembly(event.session) }
        io.to(assemblyRoom(event.session.gameId)).emit('game.assemblyUpdated', payload)
        for (const absent of event.absentUserIds) io.to(userRoom(absent)).emit('game.assemblyUpdated', payload)
        return
      }
      case 'assemblyClosed': {
        const payload = { gameId: event.gameId }
        for (const absent of event.absentUserIds) io.to(userRoom(absent)).emit('game.assemblyClosed', payload)
        return
      }
      case 'playerConnectionChanged': {
        const { gameId, playerId, connected, paused } = event
        io.to(publicRoom(gameId)).emit('game.playerConnectionChanged', { gameId, playerId, connected, paused })
        return
      }
      case 'playerLeft': {
        const { gameId, playerId, robotId, paused } = event
        io.to(publicRoom(gameId)).emit('game.playerLeft', {
          gameId, playerId, robotId, ...(paused !== undefined && { paused }),
        })
        return
      }
      case 'votesChanged': {
        io.to(publicRoom(event.gameId)).emit('game.votesChanged', {
          gameId: event.gameId, proposals: event.proposals,
        })
        return
      }
      default:
        kind satisfies never
    }
  }
}
