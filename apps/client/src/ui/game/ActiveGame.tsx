/*
 * Authors:
 * Nathan Dane - s244832
 * Hanan Choudhary Hadayat- s253866
 * Abid - s252729
 * Eirik Sigurstein - s242338
 * Charlie Goddard - s245415
 * Malte Janssen - s254294
 */

import DraggedCard from './program/DraggedCard.tsx'
import useCardDrag from './program/useCardDrag.ts'
import { useLayoutEffect, useRef, useState } from 'react'
import './ActiveGame.css'
import BoardViewport from './board/BoardViewport.tsx'
import PlayerPanel from './players/PlayerPanel.tsx'
import GameMenu from '../shared/GameMenu.tsx'
import PlayerInteractionConsole from './decisions/PlayerInteractionConsole.tsx'
import ProgrammingHand from './program/ProgrammingHand.tsx'
import RegisterPanel from './program/RegisterPanel.tsx'
import OtherPlayersPanel from './players/OtherPlayersPanel.tsx'
import useGameKeybinds from './program/useGameKeybinds.ts'
import { 
  canProgram, 
  canFinishUpgrade,
  canUseUpgrades,
  getShownRound,
  isUpgrading,
  isSubmittableProgram,
  getOtherPlayers,
  getChoosingRegister,
  getFinalStandings,
  type ClientGameState , 
  type ProgramCard 
} from '../../domain/game/gameState.ts'
import type useGameConnection from './useGameConnection.ts'
import LeaveGameButton from './leave/LeaveGameButton.tsx'
import VoteControl from './leave/VoteControl.tsx'
import Panel from './Panel.tsx'
import GameOverBanner from './completion/GameOverBanner.tsx'
import FinalStandings from './completion/FinalStandings.tsx'
import UpgradeShopPanel from './upgrade/UpgradeShopPanel.tsx'


function isGameOver(state: ClientGameState): boolean {
  return state.winner !== null && !state.playback.active
}

function getGameStatus(state: ClientGameState, decisionStatus: string | null): string {
  if (!state.connected) return 'Not connected'
  if (state.assignment === null) return 'Loading game…'
  if (isGameOver(state)) return 'Game over'
  if (state.paused) {
    const names = state.players.filter((player) => !player.connected).map((player) => player.username)
    return names.length > 0 ? `Game paused · Waiting for ${names.join(', ')}` : 'Game paused'
  }
  if (decisionStatus) return decisionStatus
  if (state.playback.active || state.phase === 'EXECUTING') return 'Executing'
  if (state.phase === 'UPGRADE') {
    const done = state.players.find((player) => player.playerId === state.assignment?.playerId)?.upgradeDone
    return done || state.upgradeRequest === 'pending' ? 'Waiting for players…' : 'Press Done to continue'
  }
  if (state.phase === 'PROGRAMMING') {
    if (!state.handReady) return 'Waiting for cards…'
    if (state.submission === 'accepted') return 'Program accepted · Waiting for other players'
    return 'Programming'
  }
  return 'Waiting'
}

function ActiveGame({ game, username, leaving, onLeave, onLogout, onSettings }: {
  game: ReturnType<typeof useGameConnection>
  username: string
  leaving: boolean
  onLeave: () => void
  onLogout: () => void
  onSettings: () => void
}) {
  const { state, dispatch, submit, activateUpgrade, buyUpgrade } = game
  const [adjourning, setAdjourning] = useState(false)
  const [handOrder, setHandOrder] = useState<{
    deal: readonly ProgramCard[]
    cards: readonly ProgramCard[]
  }>()
  const hand = handOrder?.deal === state.hand ? handOrder.cards : state.hand
  const disabled = leaving || state.paused || !canProgram(state)
  const handleRemove = (registerIndex: number) => dispatch({ type: 'remove', registerIndex })
  const handleMove = (fromIndex: number, toIndex: number) =>
    dispatch({ type: 'move', fromIndex, toIndex })
  const handlePlaceCard = (card: ProgramCard, registerIndex: number) =>
    dispatch({ type: 'place', cardId: card.id, registerIndex })
  const clearRegisters = useRef<(() => void) | null>(null)
  const handleUndo = () => dispatch({ type: 'undo' })
  const handleRedo = () => dispatch({ type: 'redo' })
  const hasHand = state.handVersion > 0
  const showInteractionConsole = state.decisionPlayerId !== null && !state.playback.active && !state.aborted && state.winner === null
  const decisionPlayerName = state.players.find(({ playerId }) => playerId === state.decisionPlayerId)?.username ?? 'another player'
  const decisionStatus = state.decisionGroup ? 'Your turn to choose' : `Waiting for ${decisionPlayerName} to choose`
  const handRetired = !state.handReady || state.phase !== 'PROGRAMMING' ||
    state.programmingTimer.status === 'CLOSED' || state.submission === 'accepted'
  const status = getGameStatus(state, showInteractionConsole ? decisionStatus : null)
  const disconnectedNames = state.players.filter((player) => !player.connected).map((player) => player.username)
  const { active } = state.playback
  const activeCard = active && !('kind' in active) && !active.rebootsStaged ? active : null
  const lastCheckpoint = state.assignment ? state.playback.checkpoints.get(state.assignment.playerId) ?? 0 : 0
  const energy = state.assignment ? state.playback.energy.get(state.assignment.playerId) ?? 0 : 0
  const player = state.players.find((candidate) => candidate.playerId === state.assignment?.playerId)
  const displayedRegisters = state.playbackProgram ?? state.registers
  const publicRegisters = player && (state.playbackRegisters?.get(player.playerId) ?? player.registers)
  const choosingRegister = getChoosingRegister(state)
  const highlight = activeCard ?? choosingRegister
  const activeRegister = highlight && highlight.playerId === state.assignment?.playerId
    ? highlight.registerIndex : null
  const playedCardIds = new Set(displayedRegisters.flatMap((card, index) =>
    card && publicRegisters?.[index]?.status === 'REVEALED' && index !== activeRegister ? [card.id] : [],
  ))
  const gameOver = isGameOver(state) && state.connected
  const adjournProposal = state.proposals.find(({ action }) => action.kind === 'ADJOURN_GAME')
  const adjournPanel = !gameOver && state.connected && (adjourning || adjournProposal?.voters.length) ? (
    <Panel className="adjourn-vote" label="Adjourn game">
      If all connected players agree, progress this round is lost. Resume from the last saved round.
      {adjournProposal ? (
        <VoteControl key={adjournProposal.proposalId} proposal={adjournProposal} label="Adjourn game"
          buttonLabel={adjournProposal.voters.length + 1 === adjournProposal.votesRequired ? 'Adjourn now' : 'Vote to adjourn'}
          ownPlayerId={state.assignment?.playerId} disabled={leaving} vote={async (id, yes) => {
            const accepted = await game.vote(id, yes)
            if (accepted) setAdjourning(false)
            return accepted
          }} />
      ) : <p role="status">Voting is unavailable right now.</p>}
      {!adjournProposal?.voters.length && (
        <button className="game-popup__action" type="button" onClick={() => setAdjourning(false)}>Cancel</button>
      )}
    </Panel>
  ) : null
  const upgrading = isUpgrading(state)
  const ownRobot = state.playback.robots.find((robot) => robot.robotId === state.assignment?.robotId)
  const robotColour = ownRobot?.colour
  const winnerRobotId = state.players.find((candidate) => candidate.playerId === state.winner?.playerId)?.robotId
  const winnerRobot = state.playback.robots.find((robot) => robot.robotId === winnerRobotId)
  const winnerColour = winnerRobot?.colour
  // The camera glides to the winner once; players can then look around freely.
  const winnerFocus = gameOver && winnerRobot ? winnerRobot.position.coordinate : null
  const celebration = gameOver && winnerRobot
    ? { robotId: winnerRobot.robotId, colour: winnerRobot.colour, checkpointNumber: state.checkpointCount }
    : null
  const registeredCardIds = new Set(
    state.registers.flatMap((card) => (card ? [card.id] : [])),
  )
  const [highlightedIndex, highlightCard, pendingDelete, awaitingSubmitConfirm] = useGameKeybinds(
    hand, registeredCardIds, disabled, handlePlaceCard, handleRemove,
    () => clearRegisters.current?.(), handleUndo, handleRedo, submit, isSubmittableProgram(state.registers),
  )
  const cardDrag = useCardDrag({
    cards: hand,
    registers: state.registers,
    disabled,
    onPlace: handlePlaceCard,
    onRemove: handleRemove,
    onMove: handleMove,
    onReorder: (cards) => {
      setHandOrder({ deal: state.hand, cards })
      if (highlightedIndex !== null) highlightCard(cards.indexOf(hand[highlightedIndex]))
    },
  })
  const { resetDrag } = cardDrag
  useLayoutEffect(() => {
    clearRegisters.current = () => {
      if (state.registers.every((card) => card === null)) return
      resetDrag()
      dispatch({ type: 'clear' })
    }
  }, [resetDrag, dispatch, state.registers])
  return (
    <div className="game">
      <div className="game-topbar">
        <GameMenu username={username} onLeave={onLeave} leaveDisabled={leaving || !state.connected}
          onAdjourn={gameOver ? undefined : () => setAdjourning(true)} onLogout={onLogout} onSettings={onSettings} />
      </div>
      {state.board && (
        <BoardViewport
          board={state.board}
          robots={state.playback.robots}
          panelStep={active && 'panels' in active && !active.rebootsStaged ? active : undefined}
          laserStep={active && 'beams' in active ? active : undefined}
          focus={winnerFocus}
          celebration={celebration}
          takenEnergyCubes={state.playback.takenEnergyCubes}
        />
      )}
      <div className="game-overlay">
        <aside className="game-hud" aria-label="Game controls">
          <div className="game-hud__content">
            <PlayerPanel
              player={{ name: username, lastCheckpoint, energy, upgrades: player?.upgrades ?? [] }}
              onUseUpgrade={(card) => activateUpgrade(card.cardId)}
              useUpgradeDisabled={leaving || !canUseUpgrades(state)}
              robotColour={robotColour}
              checkpointCount={state.checkpointCount}
              round={gameOver ? undefined : getShownRound(state)}
              damageCounts={state.playback.damageCounts}
            />
            {!state.paused && adjournPanel}
            {!gameOver && !upgrading && (
              <RegisterPanel
                registers={displayedRegisters}
                activeRegister={activeRegister}
                showStep={activeCard !== null}
                executing={Boolean(state.playback.active) || state.phase === 'EXECUTING'}
                playedCardIds={playedCardIds}
                disabled={disabled}
                submission={state.submission}
                locked={state.phase === 'PROGRAMMING' && !state.playback.active && state.submission === 'accepted'}
                status={status}
                localDeadline={game.state.localDeadline}
                error={state.error}
                pendingDelete={pendingDelete}
                awaitingSubmitConfirm={awaitingSubmitConfirm}
                cardDrag={cardDrag}
                onConfirm={submit}
              />
            )}
          </div>
        </aside>
        {gameOver && (
          <FinalStandings standings={getFinalStandings(state)} checkpointCount={state.checkpointCount} />
        )}
        {state.phase && !gameOver && (
          <OtherPlayersPanel
            players={getOtherPlayers(state)}
            checkpointCount={state.checkpointCount}
            phase={state.playback.active ? 'EXECUTING' : state.phase}
            activeAction={activeCard}
            choosingRegister={choosingRegister}
            handVersion={activeCard?.handVersion ?? state.handVersion}
            paused={state.paused || !state.connected}
          />
        )}
        {hasHand && !gameOver && !upgrading && !state.rebootDecision && (
          <ProgrammingHand
            key={state.handVersion}
            cards={hand}
            retired={handRetired}
            registeredCardIds={registeredCardIds}
            playedCardIds={displayedRegisters === state.registers ? playedCardIds : undefined}
            disabled={disabled}
            highlightedIndex={highlightedIndex}
            onHighlightCard={highlightCard}
            cardDrag={cardDrag}
          />
        )}
        {upgrading && (
          <UpgradeShopPanel
            shop={state.upgradeShop}
            localDeadline={state.localDeadline}
            playerId={state.assignment?.playerId ?? null}
            energy={energy}
            owned={player?.upgrades ?? []}
            buyerName={state.players.find(({ playerId }) => playerId === state.upgradeShop?.buyerId)?.username ?? 'another player'}
            disabled={leaving || !canFinishUpgrade(state)}
            status={status}
            error={state.error}
            onBuy={(card) => buyUpgrade(card.cardId)}
            onDone={game.finishUpgrade}
          />
        )}
        {showInteractionConsole && (
          <PlayerInteractionConsole
            group={state.decisionGroup}
            robot={ownRobot}
            waitingFor={decisionPlayerName}
            disabled={leaving || state.paused || !state.connected}
            submitting={state.submittingDecisions}
            error={state.error}
            onDone={game.submitDecisions}
          />
        )}
        {gameOver && (
          <GameOverBanner
            winnerName={state.winner?.username ?? ''}
            isWinner={state.winner?.playerId === state.assignment?.playerId}
            winnerColour={winnerColour}
            leaving={leaving}
            onLeave={onLeave}
          />
        )}
        {cardDrag.drag && <DraggedCard drag={cardDrag.drag} />}
      </div>
      {!gameOver && (state.paused || !state.connected) && (
        <div className="game-scrim">
          <div className="game-popup">
            <h2>{!state.connected
                  ? 'Connection to server lost'
                  : disconnectedNames.length > 0
                    ? `${disconnectedNames.join(', ')} ${disconnectedNames.length === 1 ? 'has' : 'have'} disconnected`
                    : 'A player has disconnected'}
            </h2>
            <div className="disconnect-spinner" role="status"/>
            {state.connected && !state.aborted && state.winner === null && state.proposals.map((proposal) => {
              const { action } = proposal
              if (action.kind !== 'KICK_DISCONNECTED_PLAYER') return null
              const target = state.players.find((member) => member.playerId === action.targetPlayerId)
              return target && !target.connected && (
                <VoteControl key={proposal.proposalId} proposal={proposal} label={target.username}
                  buttonLabel={`Vote to kick ${target.username}`} ownPlayerId={state.assignment?.playerId}
                  disabled={leaving} vote={game.vote} />
              )
            })}
            <LeaveGameButton onLeave={onLeave} disabled={leaving || !state.connected} />
            {adjournPanel ?? (
              <button className="game-popup__action game-popup__leave" type="button"
                disabled={leaving || !state.connected} onClick={() => setAdjourning(true)}>
                Adjourn game
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default ActiveGame
