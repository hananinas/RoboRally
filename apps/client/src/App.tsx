/*
 * Authors:
 * Nathan Dane - s244832
 * Pratha - s261483
 * Hanan Choudhary Hadayat- s253866
 * Charlie Goddard - s245415
 * Bence Gattyan - s204773
 */

import type { ReactNode } from 'react'
import { useCallback, useEffect, useState } from 'react'
import { API_ROOT } from './transport/http.ts'
import { REFERENCE_UNAVAILABLE } from './application/api.ts'
import ActiveGame from './ui/game/ActiveGame.tsx'
import AssemblyScreen from './ui/setup/AssemblyScreen.tsx'
import { RobotSpriteProvider } from './ui/shared/robots/robotSprites.tsx'
import EntryScreen from './ui/setup/EntryScreen.tsx'
import EntryTabs, { type EntryTab } from './ui/setup/EntryTabs.tsx'
import LobbyMapPanel from './ui/setup/LobbyMapPanel.tsx'
import LobbyListScreen from './ui/setup/LobbyListScreen.tsx'
import PastGamesScreen from './ui/saved-games/PastGamesScreen.tsx'
import ResumableGamesScreen from './ui/saved-games/ResumableGamesScreen.tsx'
import WaitingLobby from './ui/setup/WaitingLobby.tsx'
import RobotPicker from './ui/setup/RobotPicker.tsx'
import { USER_ALREADY_IN_GAME_MESSAGE } from './domain/game/gameState.ts'
import useMembershipConnection from './wiring/useMembershipConnection.ts'

function errorMessage(code: string): string {
  switch (code) {
    case 'ALREADY_HAS_MEMBERSHIP': return USER_ALREADY_IN_GAME_MESSAGE
    case 'LOBBY_NOT_FOUND': return 'This lobby is no longer available. Refresh and try again.'
    case 'LOBBY_MEMBER_DISCONNECTED': return 'A player disconnected before the game could start. Please try again.'
    case 'LOBBY_FULL': return 'This lobby is full. Choose another lobby.'
    case 'TIMEOUT': return 'The Game Service did not respond. Please try again.'
    case 'COLOUR_TAKEN': return 'That color was selected by another player. Please choose a different color.'
    case 'NOT_A_MEMBER': return 'You do not hold a seat in that game.'
    case 'NO_LONGER_A_MEMBER': return 'The other players continued that game without you.'
    case 'GAME_ENDED': return 'That game is over. You can find it under Past games.'
    case 'BOARD_UNAVAILABLE': return 'That game\'s map is no longer available, so it cannot be continued.'
    case 'GAME_NOT_FOUND': return 'That game is no longer available. Refresh and try again.'
    case 'ROSTER_CHANGED': return 'Attendance changed. Review the players before resuming.'
    case 'MEMBER_RECONNECTING': return 'A player is reconnecting. Wait for them before continuing.'
    case 'NOT_OWNER': return 'Only the player who reopened the game can continue it.'
    case REFERENCE_UNAVAILABLE: return 'Some game data could not be loaded. Refresh and try again.'
    default: return 'The request could not be completed. Please try again.'
  }
}

function App() {
  const [tab, setTab] = useState<EntryTab>('lobbies')
  const showSavedGames = useCallback(() => setTab('resumable'), [])
  const {
    connection, game, membership, busy, lobbies, maps, mapsLoaded, colors, robots, listError, referenceError,
    savedGamesRevision,
    createLobby, joinLobby, startLobby, leaveMembership, refreshLobbies, refreshResumableGames, retrySync, selectRobot,
    reopenGame, startAssembly, api,
  } = useMembershipConnection(showSavedGames)

  const selectTab = (next: EntryTab) => {
    setTab(next)
    if (next === 'lobbies') refreshLobbies()
    if (next === 'resumable') refreshResumableGames()
  }

  useEffect(() => {
    if (connection.status === 'unauthenticated') window.location.href = `${API_ROOT}/auth/login`
  }, [connection.status])

  const logout = () => { window.location.href = `${API_ROOT}/auth/logout` }
  const openSettings = () => { window.location.href = `${API_ROOT}/auth/settings` }

  // Keep the existing game visible while membership.get restores membership after reconnecting.
  if ((membership.status === 'in-game' || membership.status === 'resyncing') && membership.user && game.state.assignment) {
    return (
      <RobotSpriteProvider robots={robots}>
        <ActiveGame game={game} username={membership.user.username} leaving={busy} onLeave={leaveMembership} onLogout={logout} onSettings={openSettings} />
      </RobotSpriteProvider>
    )
  }

  if (connection.status === 'unauthenticated') {
    return <EntryScreen><p>Redirecting to login…</p></EntryScreen>
  }

  const offeredRobots = robots.filter((robot) => !robot.retired)
  const browsing = membership.status === 'browsing' || membership.status === 'joining'
  const errorCode = ('error' in membership && membership.error) || referenceError || (browsing && tab === 'lobbies' && listError)
  const error = errorCode ? errorMessage(errorCode) : connection.error
  let content: ReactNode
  if (membership.status === 'browsing' || membership.status === 'joining') {
    content = <>
      <EntryTabs active={tab} onSelect={selectTab} />
      {tab === 'lobbies' && <LobbyListScreen
        username={membership.user.username} error={error} lobbies={lobbies} maps={maps} mapsLoaded={mapsLoaded}
        pending={busy || membership.status === 'joining'} connected={connection.status === 'connected'}
        onCreate={createLobby} onJoin={joinLobby} onRefresh={refreshLobbies} mapIconUrl={api.mapIconUrl}
      />}
      {tab === 'resumable' && <ResumableGamesScreen
        api={api} revision={savedGamesRevision} maps={maps} error={error}
        disabled={busy || connection.status !== 'connected'} onReopen={reopenGame}
      />}
      {tab === 'past' && <PastGamesScreen api={api} maps={maps} robots={robots} />}
    </>
  } else if (membership.status === 'in-assembly') {
    content = <AssemblyScreen
      assembly={membership.assembly} maps={maps} robots={robots} userId={membership.user.userId}
      disabled={busy || connection.status !== 'connected'}
      onStart={startAssembly} onBackOut={leaveMembership}
    />
  } else if (membership.status === 'in-lobby') {
    content = <WaitingLobby
      lobby={membership.lobby} robots={robots} userId={membership.user.userId}
      disabled={busy || connection.status !== 'connected'}
      onStart={startLobby} onLeave={leaveMembership}
    />
  } else {
    content = <>
      <p>Restoring session…</p>
      <button className="entry-secondary-button" type="button" disabled={busy || connection.status === 'connecting'} onClick={retrySync}>Retry</button>
    </>
  }
  return (
    <RobotSpriteProvider robots={robots}>
    <EntryScreen
      onLogout={connection.status === 'connected' || membership.user ? logout : undefined}
      onSettings={openSettings}
      aside={membership.status === 'in-lobby' ? (
        <>
          <LobbyMapPanel mapId={membership.lobby.mapId} maps={maps} mapIconUrl={api.mapIconUrl} />
          <aside className="entry-panel" aria-label="Your robot">
            <RobotPicker
              robots={offeredRobots}
              selectedRobotId={membership.lobby.players.find((player) => player.userId === membership.user.userId)?.robotDesignId
                ?? offeredRobots[0]?.id
                ?? ''}
              selectedColorHex={membership.lobby.players.find((player) => player.userId === membership.user.userId)?.colorHex}
              takenColorHexes={new Set(membership.lobby.players
                .filter((player) => player.userId !== membership.user.userId)
                .map((player) => player.colorHex))}
              colors={colors}
              disabled={busy || connection.status !== 'connected'}
              onSelect={selectRobot}
            />
          </aside>
        </>
      ) : undefined}
    >
      {error && (membership.status === 'in-lobby' || membership.status === 'in-assembly' || membership.status === 'resyncing' || membership.status === 'sync-failed') &&
        <p role="alert" className="entry-validation entry-validation--error">{error}</p>}
      {content}
    </EntryScreen>
    </RobotSpriteProvider>
  )
}
export default App
