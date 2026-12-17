/*
 * Authors:
 * Malte Janssen - s254294
 * Nathan Dane - s244832
 * Pratha - s261483
 */

import type { User } from '@robo-rally/game-events'
import { Lobby, type Designs, type Palette } from '@/application/lobby/Lobby'
import { LobbySession } from '@/application/lobby/LobbySession'
import type { MembershipRegistry } from '@/application/MembershipRegistry'
import type { Publish } from '@/application/events'
import type { ColorRepository } from '@/infra/ColorRepository'
import type { RobotDesignRepository } from '@/infra/RobotDesignRepository'
import type { CatalogMap } from '@/infra/MapCatalog'

export type CreateLobbyDeps = Readonly<{
  publish: Publish
  membershipRegistry: MembershipRegistry
  colorRepository: ColorRepository
  robotDesignRepository: RobotDesignRepository
}>

function palette(colorRepository: ColorRepository): Palette {
  const [first, ...rest] = colorRepository.loadOffered().map((color) => color.hex)
  if (first === undefined) throw new Error('No colour is offered, so nobody can be seated')
  return [first, ...rest]
}

function offeredDesigns(robotDesignRepository: RobotDesignRepository): Designs {
  const [first, ...rest] = robotDesignRepository.loadAll().filter((design) => !design.retired).map((design) => design.id)
  if (first === undefined) throw new Error('No robot design is offered, so nobody can be seated')
  return [first, ...rest]
}

export function createLobby(
  deps: CreateLobbyDeps,
  user: User,
  map: CatalogMap,
  name: string | undefined,
  connectionId: string,
): LobbySession {
  const lobby = new Lobby(
    name,
    { id: map.id, maxPlayers: map.board.maxPlayers },
    user,
    offeredDesigns(deps.robotDesignRepository),
    palette(deps.colorRepository),
  )
  const lobbySession = new LobbySession(deps.publish, lobby, map)
  lobbySession.attach(user, connectionId)
  deps.membershipRegistry.addLobby(lobbySession)
  deps.membershipRegistry.enterMembership(user.userId, { kind: 'lobby', lobbyId: lobbySession.lobbyId })
  return lobbySession
}
