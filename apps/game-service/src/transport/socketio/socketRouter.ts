/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 * Nathan Dane - s244832
 * Malte Janssen - s254294
 * Pratha - s261483
 * Hanan Choudhary Hadayat- s253866
 * Eirik Sigurstein - s242338
 */

import { handleListLobbies, handleCreateLobby, handleJoinLobby, handleSelectRobot, handleLeaveLobby, handleStartLobby } from '@/transport/socketio/handlers/lobbyHandlers'
import { handleGetMembership, handleSocketDisconnect } from '@/transport/socketio/handlers/membershipHandlers'
import { handleDetachGame, handleReopenGame, handleStartGame } from '@/transport/socketio/handlers/assemblyHandlers'
import { handleSubmitDecisions, handleLeaveGame, handleSubmitProgram, handleUpdateRegisters, handleBuyUpgrade, handleUseUpgrade, handleUpgradeDone, handleVote } from '@/transport/socketio/handlers/gameHandlers'
import { handleClockGet } from '@/transport/socketio/handlers/clockHandlers'
import type { Socket, SocketContext } from '@/transport/socketio/socketGateway'

export function registerSocketRoutes(context: SocketContext, socket: Socket): void {
  socket.on('clock.get', (payload, ack) => handleClockGet(socket, payload, ack))

  socket.on('lobby.list', (payload, ack) => handleListLobbies(context, socket, payload, ack))
  socket.on('lobby.create', (payload, ack) => handleCreateLobby(context, socket, payload, ack))
  socket.on('lobby.join', (payload, ack) => handleJoinLobby(context, socket, payload, ack))
  socket.on('lobby.selectRobot', (payload, ack) => handleSelectRobot(context, socket, payload, ack))
  socket.on('lobby.leave', (payload, ack) => handleLeaveLobby(context, socket, payload, ack))
  socket.on('lobby.start', (payload, ack) => handleStartLobby(context, socket, payload, ack))

  socket.on('membership.get', (payload, ack) => handleGetMembership(context, socket, payload, ack))
  socket.on('game.reopen', (payload, ack) => handleReopenGame(context, socket, payload, ack))
  socket.on('game.start', (payload, ack) => handleStartGame(context, socket, payload, ack))
  socket.on('game.detach', (payload, ack) => handleDetachGame(context, socket, payload, ack))

  socket.on('game.vote', (payload, ack) => handleVote(context, socket, payload, ack))
  socket.on('game.leave', (payload, ack) => handleLeaveGame(context, socket, payload, ack))
  socket.on('disconnect', () => handleSocketDisconnect(context, socket))
  socket.on('game.submitDecisions', (payload, ack) => handleSubmitDecisions(context, socket, payload, ack))
  socket.on('program.submit', (payload, ack) => handleSubmitProgram(context, socket, payload, ack))
  socket.on('upgrade.buy', (payload, ack) => handleBuyUpgrade(context, socket, payload, ack))
  socket.on('upgrade.use', (payload, ack) => handleUseUpgrade(context, socket, payload, ack))
  socket.on('upgrade.done', (payload, ack) => handleUpgradeDone(context, socket, payload, ack))
  socket.on('game.updateRegisters', (payload, ack) => handleUpdateRegisters(context, socket, payload, ack))
}
