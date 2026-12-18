/*
 * Author: Malte Janssen - s254294
 */

import type { Publish } from '@/application/events'
import type { SocketGateway } from '@/transport/socketio/socketGateway'
import { presentAssembly } from '@/transport/socketio/presenters/assemblyPresenter'
import { presentLobby } from '@/transport/socketio/presenters/lobbyPresenter'
import {
  presentUpgradeChange, presentUpgradeShopChanged,
  presentCardsDealt, presentBoardMovement, presentEnvironmentStepResolved, presentGameState,
  presentInitialization, presentProgramFinalized,
  presentProgrammingTimer, presentRebootEffect, presentRegistersChanged, presentRobotActionResolved,
} from '@/transport/socketio/presenters/gamePresenter'
import { requireSocket } from '@/transport/socketio/connection/socketConnection'
import { assemblyRoom, lobbyRoom, playerRoom, publicRoom, userRoom } from '@/transport/socketio/rooms'

export function createSessionBridge(io: SocketGateway): Publish {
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
      case 'handsDealt': {
        for (const { playerId, cards } of event.hands) {
          io.to(playerRoom(event.gameId, playerId)).emit('cards.dealt', presentCardsDealt(event.gameId, playerId, cards))
        }
        return
      }
      case 'damageChanged': {
        const { gameId, playerId, counts } = event
        io.to(playerRoom(gameId, playerId)).emit('cards.damageChanged', { gameId, ...counts })
        return
      }
      case 'registersChanged': {
        io.to(publicRoom(event.gameId))
          .emit('game.registersChanged', presentRegistersChanged(event.gameId, event.playerId, event.registers))
        return
      }
      case 'decisionsChanged': {
        const { gameId, group, chooserId, startedAction, completedReboot } = event
        const decision = group?.decisions[0]
        const update = {
          gameId,
          decisionPlayerId: group?.playerId ?? null,
          rebootDecision: decision?.kind === 'reboot' ? decision : undefined,
          ...(startedAction ? { startedAction: 'kind' in startedAction
            ? presentBoardMovement(gameId, startedAction)
            : presentRobotActionResolved(gameId, startedAction) } : {}),
          ...(completedReboot ? { completedReboot: presentRebootEffect(completedReboot) } : {}),
        }
        if (chooserId === null) {
          io.to(publicRoom(gameId)).emit('game.decisionsChanged', update)
          return
        }
        const chooserRoom = playerRoom(gameId, chooserId)
        io.to(publicRoom(gameId)).except(chooserRoom).emit('game.decisionsChanged', update)
        io.to(chooserRoom).emit('game.decisionsChanged', { ...update, decisionGroup: group ?? undefined })
        return
      }
      case 'upgradeBought': {
        io.to(publicRoom(event.gameId)).emit('upgrade.bought', presentUpgradeChange(event.gameId, event.bought))
        return
      }
      case 'upgradeUsed': {
        io.to(publicRoom(event.gameId)).emit('upgrade.used', presentUpgradeChange(event.gameId, event.used))
        return
      }
      case 'upgradeShopChanged': {
        io.to(publicRoom(event.gameId)).emit('upgrade.shopChanged', presentUpgradeShopChanged(event.gameId, event.shop))
        return
      }
      case 'upgradeStarted': {
        io.to(publicRoom(event.gameId)).emit('upgrade.started', { gameId: event.gameId })
        return
      }
      case 'robotActed': {
        io.to(publicRoom(event.gameId))
          .emit('robot.actionResolved', presentRobotActionResolved(event.gameId, event.result))
        return
      }
      case 'environmentResolved': {
        io.to(publicRoom(event.gameId))
          .emit('environment.stepResolved', presentEnvironmentStepResolved(event.gameId, event.changes))
        return
      }
      case 'gameAborted': {
        io.to(publicRoom(event.gameId)).emit('game.aborted', { gameId: event.gameId })
        return
      }
      case 'gameWon': {
        io.to(publicRoom(event.gameId)).emit('game.won', { gameId: event.gameId, ...event.winner })
        return
      }
      case 'gameStarted': {
        const state = presentGameState(event.session)
        for (const { player } of event.session.seatsView()) {
          io.to(playerRoom(event.session.gameId, player.id)).emit('game.started', {
            initialization: presentInitialization(event.session.game, player, state),
          })
        }
        return
      }
      case 'gameAdjourned': {
        io.to(publicRoom(event.gameId)).emit('game.adjourned', { gameId: event.gameId })
        for (const { connectionId, playerId } of event.seats) {
          requireSocket(io, connectionId).andTee((seated) => {
            void seated.leave(publicRoom(event.gameId))
            void seated.leave(playerRoom(event.gameId, playerId))
          })
        }
        return
      }
      case 'upgradeDone': {
        io.to(publicRoom(event.gameId)).emit('upgrade.playerDone', { gameId: event.gameId, playerId: event.playerId })
        return
      }
      case 'programmingTimerChanged': {
        const { gameId, timer, playerId } = event
        const audience = playerId === undefined ? publicRoom(gameId) : playerRoom(gameId, playerId)
        io.to(audience).emit('program.timerChanged', presentProgrammingTimer(gameId, timer))
        return
      }
      case 'programFinalized': {
        const { gameId, program, reason, registers } = event
        io.to(playerRoom(gameId, program.playerId))
          .emit('program.finalized', presentProgramFinalized(gameId, program, reason))
        io.to(publicRoom(gameId))
          .emit('game.registersChanged', presentRegistersChanged(gameId, program.playerId, registers))
        io.to(publicRoom(gameId)).emit('program.submitted', { gameId, playerId: program.playerId })
        return
      }
      default:
        kind satisfies never
    }
  }
}
