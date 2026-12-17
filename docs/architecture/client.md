# Client Architecture

This document explains how `apps/client` works today: where state lives, how server events turn into pixels, and where to look when you need to change something. It describes the code as it is. [proposal.md](proposal.md) records the restructuring that led to this layout.

For the wire protocol (event names, payloads, acknowledgements) see [communication.md](../communication/communication.md). For the system-level picture see [architecture.md](architecture.md). For how server events become pixels and how user input becomes commands, see [Event flow](#event-flow-server-events-to-visuals-and-back). For rendering cost, see [rendering-performance.md](rendering-performance.md).

## Contents

1. [Mental model](#mental-model)
2. [Code map](#code-map)
3. [Layers and dependency rules](#layers-and-dependency-rules)
4. [Transport: socket and HTTP](#transport-socket-and-http)
5. [Application: the session, its store and the actions](#application-the-session-its-store-and-the-actions)
6. [Game state](#game-state)
7. [Robot playback](#robot-playback)
8. [Board rendering](#board-rendering)
9. [HUD and input](#hud-and-input)
10. [Styling](#styling)
11. [Testing](#testing)
12. [Where do I look for...](#where-do-i-look-for)
13. [Existing documentation: coverage and gaps](#existing-documentation-coverage-and-gaps)
14. [Event flow: server events to visuals and back](#event-flow-server-events-to-visuals-and-back)

## Mental model

The client is a thin, stateful view of the `game-service`. There is no router and no global UI state library. Four ideas explain almost everything:

1. **One session, one store.** Everything the client knows about the player's place in the service is one immutable `Session` value (membership, game, connection flags). A `SessionStore` holds the current `Session`. Every change, whether it comes from the server, the socket or the player, is an event sent to the store, which applies it with one pure reducer, `sessionReducer`, and then tells its subscribers. The reducer delegates to two domain reducers: `membershipReducer` (am I browsing, in a lobby, in an assembly, in a game?) and `gameStateReducer` (everything about the running game).
2. **The layers mirror the server.** `domain/` holds the pure rules, `application/` holds the session and everything the player can do, `transport/` is the only code that talks to the network, and `ui/` is React. See [Layers and dependency rules](#layers-and-dependency-rules).
3. **The server is authoritative and fast; the client replays.** The server resolves a whole round of robot actions immediately and emits them as `robot.actionResolved` and `environment.stepResolved` events (gears, conveyors, lasers, checkpoints). Reboot choices arrive in `game.decisionsChanged`. The client puts them in a queue and plays them back on timers so the player can follow what happened.
4. **The board is DOM, not canvas.** The board is built from absolutely positioned `<div>` and `<svg>` elements stacked in layers. Parallax, zoom and hover effects are produced by an imperative animation loop that writes CSS properties directly.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 25, "rankSpacing": 35, "padding": 6}}}%%
flowchart TB
    GS["game-service"]
    WIRE["wiring/ + App.tsx<br/>builds it all, picks the screen"]

    subgraph UI["ui/"]
        SCREENS["setup/ saved-games/<br/>game/"]
    end

    subgraph TR["transport/"]
        IN["incoming.ts"]
        CMD["commands.ts"]
        HTTP["http.ts"]
    end

    subgraph APPL["application/"]
        ST["SessionStore"]
        ACT["actions + runCommand"]
    end

    subgraph DOM["domain/"]
        RED["reducers"]
    end

    GS -->|events| IN
    GS <-->|request / ack| CMD
    GS <-->|GET| HTTP
    WIRE -->|session, lists, actions| SCREENS
    IN -->|store.send| ST
    CMD <-->|send / answer| ACT
    SCREENS -->|call| ACT
    SCREENS -->|read session, local events| ST
    ACT -->|events| ST
    ST -.->|notifies subscribers| ACT
    ST -->|applies each event| RED
```

Arrows show the direction of data or calls at runtime; a double arrow is a request with its answer. `wiring/useMembershipConnection.ts` is what connects the layers: it passes `store.send` to the socket subscription, builds the commands and actions, and loads the reference lists.

The C4 component diagram in [figures/component-client.puml](figures/component-client.svg) shows the same five parts at a coarser level: `ui/`, `wiring/`, `application/`, `domain/` and `transport/`.

## Code map

All paths are relative to `apps/client/`.

```text
index.html, vite.config.ts            Vite SPA; /socket.io is proxied to game-service in e2e runs
.oxlintrc.json                        Lint rules, including the import rules between layers
src/
  main.tsx                            React root: imports index.css, renders <App />
  App.tsx                             Chooses the screen from membership + game state; error-code messages
  index.css                           Global styles
  wiring/                             The one place that connects every layer
    useMembershipConnection.ts        Builds the store, commands and actions; subscribes the socket;
                                      loads reference data; returns what App.tsx renders
    useGameSocket.ts                  Creates the socket, tracks connection status
  domain/                             Pure rules. No React, no network, imports nothing else in src/
    serverEvent.ts                    The union of events the server sends
    membership/membershipState.ts     MembershipState + membershipReducer
    game/gameState.ts                 ClientGameState, events, reducer, selectors
    game/board/                       boardModel, boardFromSnapshot (wire Board -> BoardRenderModel),
                                      playback.ts (playback reducer, timings), demo and test boards
  application/                        What the player can do. Imports domain/ only
    session.ts                        Session, sessionReducer, SessionStore, createSessionStore
    command.ts                        ActionDeps, canRun, runCommand, afterStart
    commands.ts                       The Commands interface: the requests the actions may send
    api.ts                            The Api interface: HTTP reads, REFERENCE_UNAVAILABLE
    actions.ts                        createActions: assembles every action group
    lobby/lobbyActions.ts             list, join, create, selectRobot, start
    assembly/assemblyActions.ts       reopen, start(absentUserIds) (a reopened saved game)
    game/gameActions.ts               submit, decisions, upgrade, vote, clock and register sync
    leave.ts, resync.ts               Leave lobby/assembly/game; ask where the player is
    testSupport.ts                    Stores and stub commands for the unit tests
  transport/                          The only code that talks to the network
    socket.ts, commands.ts            Socket.IO client; acknowledged requests
    incoming.ts                       Server events and connection changes, delivered to a callback
    http.ts                           fetch for /maps, /colors, /robot-designs, /games/...
  ui/                                 React. Imports application/ and domain/, never transport/ or wiring/
    shared/                           useSession, GameMenu, GameSeat, waiting-lobby.css, keybinds, ui-tokens.css,
                                      robots/ (sprites, previews)
    setup/                            Lobby side: EntryScreen, EntryTabs, LobbyListScreen, WaitingLobby,
                                      AssemblyScreen, RobotPicker, LobbyMapPanel, MapLegend, entry-tokens.css
    saved-games/                      ResumableGamesScreen, PastGamesScreen, GameRow, useGameResource
    game/                             ActiveGame, useGameConnection, Panel, hud-tokens.css
      board/                          BoardViewport, boardConfig, boardScene, boardMath, laserBeam,
                                      useBoardInteraction, useRobotPlayback, assets/*.hbls
      program/                        RegisterPanel, ProgrammingHand, cards, drag and keybinds
      players/ decisions/ upgrade/    Player panels, reboot and card choices, upgrade panel
      completion/ leave/              Game over and standings; leave and vote controls
tests/                                Playwright e2e + fixtures (see Testing)
```

Unit tests sit next to the code they test (`*.test.ts`).

## Layers and dependency rules

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 20, "rankSpacing": 30, "padding": 6, "htmlLabels": true}}}%%
flowchart LR
    wiring["wiring/, App.tsx, main.tsx<br/>(may import anything)"]
    ui["ui/"]
    transport["transport/"]
    application["application/"]
    domain["domain/"]

    wiring --> ui
    wiring --> transport
    ui --> application
    transport --> application
    application --> domain
    ui -.-> domain
    transport -. "types only" .-> domain
```

An arrow means "may import". Data flows the other way as well: `transport/` delivers events into the store that `application/` defines, and implements the `Commands` and `Api` interfaces that `application/` declares.


| Layer | Holds | May import | Must not import |
| --- | --- | --- | --- |
| `domain/` | Reducers, state, board model, playback rules | Itself | everything else in `src/`, `react`, `socket.io-client` |
| `application/` | Session store, actions, the `Commands` and `Api` interfaces | `domain/` | `transport/`, `ui/`, `wiring/`, `react`, `socket.io-client` |
| `transport/` | Socket.IO and `fetch`, which implement `Commands` and `Api` | `application/`, `domain/` (types) | `ui/`, `wiring/`, `react` |
| `ui/` | React components and hooks | `application/`, `domain/` | `transport/`, `wiring/`, `App.tsx`; `ui/shared` imports no screen folder; `ui/game`, `ui/setup` and `ui/saved-games` import each other not at all |
| `wiring/`, `App.tsx`, `main.tsx` | Composition | everything | |

The rules are enforced by `no-restricted-imports` overrides in [.oxlintrc.json](../../apps/client/.oxlintrc.json), so `pnpm lint` fails when a layer reaches where it should not. This is the same shape as the server's `domain/` ← `application/` ← `transport/`.

## Transport: socket and HTTP

`wiring/useGameSocket.ts` creates the Socket.IO client (through `transport/socket.ts`) and exposes a `status`: `connecting | connected | connection-error | unauthenticated | disconnected`. Authentication is by session cookie only (the BFF design); an unauthenticated connection is reported as `unauthenticated` and the UI sends the user to the login page. A `SOCKET_SESSION_EXPIRED` connect error replaces the socket with a fresh one, and an `io server disconnect` triggers an immediate reconnect.

`transport/commands.ts` implements the `Commands` interface from `application/commands.ts`: one function per request, each sent with a timeout (`ACKNOWLEDGEMENT_TIMEOUT_MS`, 5000) that rejects when no acknowledgement arrives. `transport/incoming.ts` does the other direction: `subscribeToServerEvents` hands every server event to a callback (dropping events while the socket is disconnected, and failing to compile when a new wire event is not listed), and `subscribeToConnection` reports `connect`, `disconnect` and `connect_error`. `transport/http.ts` implements `Api`.

## Application: the session, its store and the actions

### Session and store

```mermaid
stateDiagram-v2
    [*] --> resyncing
    resyncing --> browsing: NO_MEMBERSHIP
    resyncing --> in_lobby: IN_LOBBY
    resyncing --> in_game: IN_GAME
    resyncing --> sync_failed: timeout or other
    sync_failed --> resyncing: Retry
    browsing --> joining: create / join
    joining --> in_lobby: LOBBY_JOINED
    joining --> browsing: rejected
    browsing --> in_assembly: reopen
    in_lobby --> in_game: game.started
    joining --> in_game: game.started
    in_assembly --> in_game: game.started
    in_lobby --> browsing: left
    in_assembly --> browsing: left
    resyncing --> in_assembly: IN_ASSEMBLY
    in_game --> browsing: left / adjourned
```

Every state also moves to `resyncing` on `sync-requested` (an unanswered command, or a reconnect with unsaved register edits), and every state except `in_game` on `disconnect`.

The `Session` ([session.ts](../../apps/client/src/application/session.ts)) is:

| Field | Meaning |
| --- | --- |
| `membership` | `MembershipState`: `resyncing \| browsing \| joining \| in-lobby \| in-assembly \| in-game \| sync-failed` |
| `game` | `ClientGameState`, empty until the player is in a game |
| `epoch` | Increases every time the connection is lost. An answer that started in an earlier epoch is stale and dropped |
| `connected`, `busy` | The socket is connected; a command is awaiting its acknowledgement |

An **assembly** is the waiting room of a reopened saved game: the seat-holders gather there (each with a presence of `CONNECTED`, `RECONNECTING` or `ABSENT`) until the player who reopened it continues the game. It is the lobby's counterpart for a game that already has players, and it closes when no seat is connected. The name is the server's (`game.reopen`, `ASSEMBLING`, `IN_ASSEMBLY`, `game.assemblyUpdated`); see [Assembling](../communication/communication.md#assembling).

`sessionReducer` routes each event to the membership reducer, the game reducer or both, bumps `epoch` on `disconnected`, handles `connected` (a recovered connection keeps the game as it was unless a register edit may have been lost; otherwise the session resyncs) and the `command-started` / `command-finished` bookkeeping. When an event puts the player into a game, it also hands the game reducer the initialisation. `createSessionStore()` wraps it: `send(event)` applies the event synchronously, and `subscribe` listeners hear each change, in order, even when a listener sends events of its own.

`in-game` ignores `disconnect` so the game screen can show its reconnecting overlay instead of flashing back to the lobby. `sync-failed` is reached from `resyncing` on timeout or an unexpected result.

### Actions and `runCommand`

`createActions({ store, commands }, options)` ([actions.ts](../../apps/client/src/application/actions.ts)) builds everything the player can do as functions over the store; its dependencies are `ActionDeps = { store, commands }`. The groups are `lobby` (`list`, `join`, `create`, `selectRobot`, `start`), `assembly` (`reopen`, `start`), `game` (`submitProgram`, `submitDecisions`, `finishUpgrade`, `vote`, `keepInStep`), `leave` and `resync`, plus `watch()`, which starts the two background jobs: `resync`'s `keepSynced` (ask `membership.get` whenever the session is `resyncing` and connected, retried every 500 ms up to 10 times while the server answers `ALREADY_HAS_MEMBERSHIP`) and the game's `keepInStep`.

Acknowledged commands that change membership all go through one function, `runCommand(store, operation, ifUnanswered)` ([command.ts](../../apps/client/src/application/command.ts)):

1. Does nothing unless `canRun`: connected, and no other command in flight.
2. Marks the session `busy`, runs `operation`, which returns the event (or events) the answer turns into.
3. Applies them, unless the connection was lost meanwhile (the `epoch` changed), which already freed the session and made the answer stale.
4. If the operation throws (no acknowledgement), applies what `ifUnanswered` says, because the command may still have taken effect: `resync` (the default: ask where the player is), `resync-unless-in-game`, `report-timeout` (used by the resync itself, which has nothing to ask) or `resync-and-report-timeout` (used by `selectRobot`).
5. Frees the session.

It resolves to whether the answer arrived and was applied. Game commands (`submitProgram`, `vote`, ...) do not use it: they can overlap with other work, so each captures the `epoch` and ignores an acknowledgement from an older one.

### The wiring hook

[wiring/useMembershipConnection.ts](../../apps/client/src/wiring/useMembershipConnection.ts) is the only place that connects the layers:

- It creates the socket (`useGameSocket`), the store (`createSessionStore`), the commands (`createCommands(socket)`) and the actions (`createActions`), and starts `actions.watch()`.
- It forwards server events and connection changes into the store: `subscribeToServerEvents(socket, store.send)` and `subscribeToConnection`. A `USER_ALREADY_IN_GAME` connect error while the game is showing disconnects the socket. It bumps `savedGamesRevision` when `game.assemblyClosed` arrives, and when `game.assemblyUpdated` arrives while browsing (neither changes the session, so the store would not announce them), so the saved-games list loads again. A store listener calls `onReturnToSaved` (the App switches to the saved-games tab) on `game.adjourned`, or on `left` out of an assembly.
- Reference data is loaded over HTTP, not Socket.IO: `/maps` (while browsing or in an assembly), `/colors` and `/robot-designs` (while in a lobby or a game). The saved-games screens load `/games/resumable`, `/games/past` and `/games/past/:id` themselves with `useGameResource(load, revision)`; the loader is a method of the `Api` that `App` passes down, so `ui/` still never imports `transport/`. The robot list feeds `RobotSpriteProvider`, which supplies robot sprites to the lobby and the board.
- It returns the connection status, the session's parts, the loaded lists and the action functions that `App.tsx` passes down to the screens.

[src/App.tsx](../../apps/client/src/App.tsx) is the "router": if the membership is `in-game` (or `resyncing`) and the game has an assignment, render `ActiveGame`; otherwise render `EntryScreen` with `EntryTabs` (`LobbyListScreen`, `ResumableGamesScreen`, `PastGamesScreen`), `AssemblyScreen` (a reopened game) or `WaitingLobby` (with `LobbyMapPanel` and `RobotPicker`), or a "Restoring session" placeholder. It also owns the error-code to message map and the redirect to `/auth/login`, `/auth/logout` and `/auth/settings`.

## Game state

### The state

`ClientGameState` ([gameState.ts](../../apps/client/src/domain/game/gameState.ts)) groups into:

| Group | Fields |
| --- | --- |
| Connection | `connected`, `registersUnsaved`, `localDeadline`, `error`, `aborted` |
| Identity and roster | `assignment`, `players`, `checkpointCount`, `proposals` (disconnect votes), `winner` |
| Phase and timer | `phase` (`PROGRAMMING`, `EXECUTING`, `UPGRADE`), `programmingTimer`, `paused` |
| Decisions and upgrade | `decisionGroup`, `decisionPlayerId`, `rebootDecision`, `submittingDecisions`, `upgradeRequest` |
| Board and playback | `board` (render model), `playback` (playback state), `playbackRegisters`, `playbackProgram` |
| My programming | `hand`, `registers`, `registersPast`, `registersFuture` (undo/redo), `handVersion`, `handReady`, `pendingHand`, `submission` |

### Wire event to reducer event

`subscribeToServerEvents` hands every server event to `store.send` unchanged. `sessionReducer` gives the ones meant for the game (once the game has an `assignment`) to `gameStateReducer`, which treats the wire event itself as its input. The table lists what each one does.

| Wire event (also the reducer event) | Main effect |
| --- | --- |
| (ack of `membership.get`, or `game.started`) | Becomes the local `joined` event: replace state from the full snapshot; build board and playback state |
| `cards.damageChanged` | Damage-card supply counts |
| `cards.dealt` | New hand; held in `pendingHand` until previous playback finishes |
| `program.finalized` | Locked-in registers for everyone, kept for playback display |
| `program.timerChanged` | Update `programmingTimer`; `keepInStep` then samples the clock |
| `program.submitted` | Mark another player as submitted |
| `game.registersChanged` | Public view of another player's registers |
| `robot.actionResolved` | Enqueue in playback |
| `environment.stepResolved` | Enqueue in playback (gears, conveyors, lasers, checkpoints, energy) |
| `game.decisionsChanged` | Reboot/decision group; may start an action and queue staged reboot animations |
| `upgrade.started` | Enter the `UPGRADE` phase and reset per-round player flags |
| `upgrade.playerDone` | Mark another player as done upgrading |
| `game.votesChanged` | Disconnect-vote proposals |
| `game.playerLeft` | Remove player and robot, update playback |
| `game.playerConnectionChanged` | Connected flag |
| `game.won` / `game.aborted` | End of game |
| `connected` / `disconnected` / `connect-error` (from the socket) | `reconnected` / `disconnected` / `connect-error`: connection overlay and error text |

Local-only events: `place`, `remove`, `move`, `clear`, `undo`, `redo` (editing registers), `submit`, `result`, `submission-unknown` (submission lifecycle), `submitting-decisions`, `upgrade-submit`, `upgrade-result`, `advance`, `complete` (playback ticks), `registers-unsaved`, `registers-saved`, `clock-sampled`, `game-error`.

### Side effects: `keepInStep`

[gameActions.ts](../../apps/client/src/application/game/gameActions.ts) has `keepInStep()`, a store subscriber that reacts to each change of the session and performs two side effects:

1. **Local deadline and clock sampling.** When the programming timer starts or changes, `localDeadline` is first estimated from the event's `serverTime` (`program.timerChanged`, or the game being entered). On entering a game, on `connected` and on `program.timerChanged`, `clock.get` is then called (up to three attempts) and the round-trip midpoint is used to refine the server deadline into a local `performance.now()` deadline (`clock-sampled`). This is what makes the countdown correct despite clock skew.
2. **Register sync.** After any register edit (`place`, `remove`, `move`, `clear`, `undo`, `redo`), the full register selection is sent via `game.updateRegisters`. While in flight `registersUnsaved` is true. If the acknowledgement fails the user sees an error and, on reconnect, the saved selection is restored.

Because the store applies events synchronously, `submitProgram()` and the other actions always see the newest state, before React re-renders.

### Commands outside `runCommand`

`submitProgram`, `submitDecisions` (`game.submitDecisions`), `finishUpgrade` (`upgrade.done`) and `vote` (`game.vote`) are separate actions. Each captures the `epoch` and ignores the acknowledgement if the connection changed. `ui/game/useGameConnection.ts` exposes them, together with the game state and the store's `send`, to `ActiveGame`, and runs the playback timer (`useRobotPlaybackTimer`).

### Submission and reconnect

- `submitProgram()` builds a payload with `createSubmission`, sends `submit` (`submission: 'pending'`), then waits for the acknowledgement. A timeout becomes `submission-unknown`, which makes the UI show an uncertain state and resolves on the next server message.
- On `connected`, if the socket was recovered (Socket.IO connection state recovery) and no register update is unsaved, the session just applies `reconnected` to the game. Otherwise membership goes back to `resyncing` and `membership.get` returns a full snapshot (`in-game`). See the reconnect figures in [communication/figures](../communication/figures/).

## Robot playback

The server does not wait for animations. A round of five registers for several robots arrives as a burst of events. The client must show them one at a time, in order, and must not let the next hand appear before the player has seen what happened.

[playback.ts](../../apps/client/src/domain/game/board/playback.ts) contains a nested reducer, `robotPlaybackReducer`, held inside `ClientGameState.playback`:

| Field | Meaning |
| --- | --- |
| `robots` | What is on screen (`DisplayRobot`: position, accumulated angle, optional `phase` and `motion` timing) |
| `pending` | Queued entries `{ action, phases, showRegister }`; `phases` are precomputed for pit reboots |
| `active` | The step currently being shown: a robot action, an environment step or a client-made `REBOOT` animation |
| `phases` | Remaining sub-steps of the active action; first is showing |
| `revealingRegister`, `lastRegister` | A short card-reveal hold before the move; which register was last shown |
| `durationMs` | How long the timer waits before the next `advance` |
| `checkpoints` | Per-player progress, revealed only when the matching `CHECKPOINTS` step is reached |

Events: `enqueue`, `advance` (timer tick), `complete`, `finish` (fast-forward everything), `reset`, `remove` (a player left).

```mermaid
sequenceDiagram
    participant S as game-service
    participant ST as transport + SessionStore
    participant G as gameStateReducer
    participant P as robotPlaybackReducer
    participant T as useRobotPlaybackTimer (ui/game/board)
    participant B as BoardViewport

    S->>ST: robot.actionResolved (x many, burst)
    ST->>G: robot.actionResolved (through sessionReducer)
    G->>P: enqueue
    P-->>G: active = first, pending = rest
    G-->>ST: new Session
    ST-->>B: playback.robots (new positions)
    ST-->>T: playback.active, durationMs
    B->>B: CSS transition animates the move
    T->>T: setTimeout(duration of active action / phase)
    T->>ST: advance (store.send)
    ST->>G: advance
    G->>P: advance
    alt phases left (pit reboot)
        P-->>G: next phase (enter / fall / respawn)
    else none left
        P->>P: startNext (applies CHECKPOINTS silently, skips empty steps)
        P-->>G: next action, or active = null
    end
    G-->>ST: new Session
    ST-->>B: next playback.robots, active step
    ST-->>T: next duration (the timer restarts), or none when idle
    Note over G: When playback is idle, pendingHand becomes the active hand
```

Details that are easy to miss:

- Positions are set to the action's **result** when the action becomes active; the visible motion is a CSS transition. A move takes 350 ms for the first tile plus 175 ms per extra tile (`ROBOT_MOVE_DURATION_MS` = 700 is the three-tile maximum); a turn takes `ROBOT_TURN_DURATION_MS` (300) and a U-turn 400. Conveyor steps take 600. The timer only paces the queue.
- Pit reboots become three phases (`pit-enter`, `pit-fall`, `pit-respawn`) per reboot, so one action can take several timer ticks. Other robots that reboot later in the same action stand still (`waiting`). Reboots chosen by a player (`game.decisionsChanged`) are played as separate client-made `REBOOT` steps (`fall`, then `landing`, with an optional `pit-clearance` phase).
- Environment steps, robot actions and `REBOOT` steps share one queue and are told apart with `'kind' in action` (environment steps carry `kind`: `GEARS`, `CONVEYORS`, `LASERS`, `CHECKPOINTS`, `ENERGY`; the client adds `REBOOT`). `LASERS` steps carry the `beams` that `BoardViewport` draws while the step is active.
- `prefers-reduced-motion` shortens every duration and skips phases.
- `pendingHand`, `handReady` and `finishPreviousRound` in `gameState.ts` coordinate the next hand with playback. This is the subtlest part of the reducer and the best-covered by tests in `gameState.test.ts`; read the tests before changing it.

## Board rendering

The board pipeline is a chain of pure transforms followed by one imperative component.

```mermaid
flowchart LR
    W["Wire Board<br/>(game-events)"] -->|"boardFromSnapshot.ts"| M["BoardRenderModel<br/>cells: tile, walls,<br/>checkpoint, reboot"]
    M -->|"boardScene.ts + recipes"| SC["BoardScene<br/>planes[layer] pieces,<br/>holes, tiles"]
    CFG["boardConfig.ts<br/>BOARD_CONFIG<br/>BOARD_COMPONENTS<br/>BOARD_RECIPES"] -->|"recipes"| SC
    CFG -->|"sprites, widths, CSS classes"| V
    SC -->|"planes, pieces"| V["BoardViewport.tsx<br/>DOM / SVG"]
    R["playback.robots,<br/>active step"] -->|"props"| V
    V <-->|"renders DOM / reads data-board-* attributes,<br/>writes transforms and CSS properties"| I["useBoardInteraction<br/>rAF loop: camera, parallax,<br/>hover, ripple"]
    U["pointer, wheel, keyboard"] -->|"input"| I
```

1. **`createBoardFromSnapshot`** (`domain/game/board/boardFromSnapshot.ts`) maps the server's tile list into a `BoardRenderModel`: a flat array of `BoardCell` (tile type such as ground, pit, gear, conveyor, laser or reboot; walls on four sides; optional `checkpointNumber`; reboot clearance direction; conveyor sprite; laser orientation and strength), plus the antenna. Cell assignment is validated (no double assignment, in-bounds).
2. **`boardConfig.ts`** is the design data. `BOARD_RECIPES` says which "slices" (a visual component on a layer 0..13) each tile type is made of. A gear is ground plus seven mechanism sprites and a direction overlay; a pillar is a 14-layer stack; an empty tile is ground plus surface; lasers and conveyors add sprites on top of the empty recipe. `BOARD_COMPONENTS` gives each slice its sprite, width and CSS class. `validateBoardRendering` runs at import time and throws if the config is inconsistent.
3. **`createBoardScene`** applies recipes to every cell and groups the resulting pieces by layer into `planes`. Walls become edge slices per side; a tile with four walls is a pillar; holes become a separate list rendered with depth steps.
4. **`BoardViewport`** renders each plane as a `div.board-plane` with `zIndex = layer`. Inside a plane are `BoardPiece`s (SVG `<use>` of an inlined sprite, or a styled `div`), checkpoint pieces, laser beams (on the `LASER_BEAM.layer` plane while a `LASERS` step is active), robot slices (a robot is up to eight stacked sprite layers, one per plane from 3 up; the artwork comes from the server's `/robot-designs` data through `useRobotSprite`, and the layers are still named `testTank1..8`) and victory effects. Tile sprite sheets (`assets/*.hbls`: lasers, antenna, conveyors, gears, reboot) are imported with `?raw` and injected as hidden SVG `<symbol>` definitions.
5. **`useBoardInteraction`** runs in a `useLayoutEffect`. It queries the DOM for `[data-board-height][data-board-tile]` (robots are recognised by the class `board-piece--test-tank`), builds a runtime table of parts, and in a `requestAnimationFrame` loop updates the canvas transform (pan and zoom), applies the parallax as one transform per depth plane (`.board-plane`), and sets CSS custom properties (`--board-piece-x/y/scale`) on a piece only while its tile is lifted by hover or a click ripple. It also handles pointer, wheel and keyboard input, and glides the camera to a `focus` tile.

Consequence: the `data-board-*` attributes written by `BoardViewport` are an **implicit contract** with `useBoardInteraction` and with the e2e tests (`board.e2e.ts` queries them heavily).

`boardMath.ts` holds the testable pure maths (`tileCentre`, `parallaxOffset`, `cellAtPoint`, `zoomAround`, `rippleHeight`, `holeProfile`, ...).

## HUD and input

[ActiveGame.tsx](../../apps/client/src/ui/game/ActiveGame.tsx) receives the entire `useGameConnection` result as a prop and derives view data inline (who is "me", other players, standings, whether the user can program, whether to show the disconnect overlay, ...). It then lays out:

- `BoardViewport` with `playback.robots`, a `focus` tile and a `celebration` when someone has won
- `RegisterPanel` (my five registers, with `ProgrammingCountdown`) and `ProgrammingHand` (my cards); during the `UPGRADE` phase `UpgradePanel` replaces the registers
- `PlayerInteractionConsole` (with `RebootFacingPanel` / `CardChoicePanel`) while a player has a pending decision, such as choosing a reboot facing
- `PlayerPanel` (which contains `GameMenu`: keybinds, settings, log out, leave) and `OtherPlayersPanel` (roster, checkpoint progress, others' public registers, playback highlights)
- `GameOverBanner`, `FinalStandings`, and a disconnect overlay (written inline in `ActiveGame.tsx`) containing `VoteControl` for the disconnected-player vote

Input helpers: `useCardDrag` (pointer drag between hand and registers, with `cardMotion.ts` for transfer animation), `useGameKeybinds` (keyboard shortcuts for placing, undoing and submitting). Card labels and icons live in one map, `cardInstructions.ts`.

## Styling

Plain CSS, no CSS-in-JS or modules. Tokens come from three levels: the shared `@robo-rally/theme` package (`tokens.css`, `board-background.css`), `ui/shared/ui-tokens.css` (global), and per-area token files (`ui/game/hud-tokens.css`, `ui/setup/entry-tokens.css`). `ActiveGame.css` (1035 lines) styles most of the HUD components; only `OtherPlayersPanel`, `GameMenu`, `FinalStandings` and `RebootFacingPanel` have their own CSS file. The board has `BoardViewport.css` next to the pipeline code.

## Testing

| Kind | Command | What it covers |
| --- | --- | --- |
| Unit (vitest) | `pnpm --filter @robo-rally/client test:unit` (node environment, no `window`) | Domain reducers (`gameState.test.ts`, `membershipState.test.ts`, `playback.test.ts`, board model), the application (`session`, `command`, `lobbyActions`, `assemblyActions`, `gameActions`, `leave` and `resync` tests, run against a real store with stub commands), transport (`commands.test.ts`, `incoming.test.ts`), board scene and math, `BoardViewport` and `RobotPreview` |
| Type check | `pnpm --filter @robo-rally/client typecheck` | `tsc -b` |
| Lint | `pnpm --filter @robo-rally/client lint` | `oxlint --type-aware`, including the import rules between layers |
| E2E, fixture server | `playwright test` (`playwright.config.ts`) | Browser plus a **fake** Socket.IO server (`tests/socket-server.ts`, driven by `game-fixture.ts` and `game-fixture-data.ts`); deterministic, scripted server messages. Most UI behaviour is tested here. |
| E2E, real service | `playwright.membership.config.ts` | Spawns the real `game-service` (`real-game-fixture.ts`, `deterministic-random.mjs`): `membership`, `reconnection`, `rounds`, `pushing-multiplayer`, `winning` |
| Board harness | `tests/board-harness.html/.tsx` | Renders `BoardViewport` with `DEMO_BOARD`, `DEMO_ROBOTS` and `useRobotPlayback`, no server; used by `board.e2e.ts` |

Remember that `packages/game-events` must be built (`pnpm build` in that package) before the game-service tests, and that e2e tests that use the real service need a freshly built `game-service` (`pnpm build` in `apps/game-service`, which writes the gitignored `dist/`) and `mkcert`.

Because the application layer takes its commands as an interface and holds no React, the whole session (reducers, store, `runCommand`, actions) is unit-tested without a browser. Only `wiring/` and `App.tsx` are covered by e2e alone.

## Where do I look for...

| I want to change/understand... | Start here |
| --- | --- |
| Which screen is shown | `App.tsx`, `domain/membership/membershipState.ts` |
| A lobby command or its error text | `application/lobby/lobbyActions.ts`, `App.tsx` (`errorMessage`) |
| What happens when a command is not acknowledged | `application/command.ts` (`runCommand`, `IfUnanswered`) |
| How a server event changes the session | `transport/incoming.ts`, `application/session.ts`, then `gameStateReducer` in `domain/game/gameState.ts` |
| Register editing, undo/redo | `placeCard`, `removeCard`, `moveCard` in `gameState.ts`; `ui/game/program/useCardDrag.ts`; saving in `application/game/gameActions.ts` |
| When the next hand appears | `activateHand`, `adoptPendingHand`, `finishPlayback`, `finishPreviousRound` in `gameState.ts` |
| Robot animation timing | `domain/game/board/playback.ts` constants, `ui/game/board/BoardViewport.css` |
| A new wire event | `packages/game-events`, then `transport/incoming.ts` (compile error until listed), `domain/serverEvent.ts`, the reducer |
| A new tile type | Wire type in `game-events`, `boardFromSnapshot.ts`, `boardModel.ts` (tile union and assignments), `ui/game/board/boardConfig.ts` (component + recipe), `assets/*.hbls`, `BoardViewport.tsx` sprite list |
| A new environment step (e.g. lasers, conveyors) | `EnvironmentStepResolved` in `game-events`, `playback.ts` (`'kind'` branches), `gameState.ts` (`environment` event), `ActiveGame.tsx` (`'kind'` checks) |
| Laser beams | `LASER_BEAM` in `boardConfig.ts`, `laserBeam.ts`, `LaserBeamPiece.tsx` |
| Reboot choice, upgrade phase | `decisions-changed` and `upgrade-*` in `gameState.ts`, `ui/game/decisions/`, `ui/game/upgrade/UpgradePanel.tsx` |
| Camera, zoom, hover, parallax | `useBoardInteraction.ts`, `boardMath.ts`, `BOARD_CONFIG` |
| Countdown accuracy | `sampleClock` in `application/game/gameActions.ts`, `ProgrammingCountdown.tsx` |
| Winner, game over | `won` event in `gameState.ts`, `ui/game/completion/`, victory parts of `BoardViewport.tsx` |
| Colours and spacing | `@robo-rally/theme`, `ui/shared/ui-tokens.css`, `ui/game/hud-tokens.css`, `ui/setup/entry-tokens.css` |
| An import the linter rejects | The layer table in [Layers and dependency rules](#layers-and-dependency-rules), `.oxlintrc.json` |

## Existing documentation: coverage and gaps

| Document | What it gives you for the client | Gap |
| --- | --- | --- |
| [architecture.md](architecture.md) | One paragraph on the client in the system view, and a short "Component View: `client`" with the C4 figure | Only the overview; this document has the detail |
| [figures/component-client.puml](figures/component-client.puml) | C4 component view of the five parts and the direction between them | Does not show the session store, the playback queue or the board pipeline; the diagrams here do |
| [communication.md](../communication/communication.md), [asyncapi.yaml](../communication/asyncapi.yaml) | Authoritative protocol, lifecycle, reconnect, voting | Says nothing about what the client does with the events (queueing, deferral of the next hand) |
| [game_model_UML.md](../game_model_UML.md) | Notes on client playback of pushes and effect timing | Scattered; no overview |
| [user-stories.md](../user-stories.md) | Client user stories | Not linked to code or tests |
| `README.md` (root) | Commands | No client section; there is no `apps/client/README.md` |

This document fills the main gap.

## Event flow: server events to visuals and back

This section follows one server event from the socket to a pixel, and one click from a component back to the socket. The listeners, commands, guards, retry constants, outcome strings and event names were checked against `transport/incoming.ts`, `application/session.ts`, `application/*/…Actions.ts`, `domain/membership/membershipState.ts` and `domain/game/gameState.ts` after the layered refactor. The "what the player sees" columns and the board half come from the sections above and from component names; they were not re-traced event by event.

### One event, several names

The same event can have more than one name. Keep this table in mind when reading the code.

| What happened | Wire name (`game-events`) | Reducer event | Seen as |
| --- | --- | --- | --- |
| A new hand is dealt | `cards.dealt` | `cards.dealt` (the wire event itself) | Hand in `ProgrammingHand` |
| A robot executed a card | `robot.actionResolved` | same | Robot moves or turns |
| Gears, conveyors, lasers, checkpoints, energy | `environment.stepResolved` | same | Board mechanisms, beams, progress |
| The programming timer changed | `program.timerChanged` | same | Countdown |
| The game began | `game.started` | same | `ActiveGame` replaces the lobby or assembly |
| Where the user belongs | ack of `membership.get`: `IN_LOBBY`, `IN_ASSEMBLY`, `IN_GAME`, `NO_MEMBERSHIP` | `membership-result` | Screen chosen; statuses are `in-lobby`, `in-assembly`, `in-game`, `browsing` |

Server events enter the reducers under their wire names. The names that exist only on the client are the local events (`lobby-requested`, `lobby-result`, `reopen-result`, `membership-result`, `sync-requested`, `left`, `connected`, `disconnected`, `submit`, `result`, `advance`, ...), sent by the actions and the wiring.

### Server to pixels

```mermaid
flowchart LR
    S["game-service"] -->|"server event"| L["subscribeToServerEvents<br/>transport/incoming.ts"]
    L --> G{"socket connected?"}
    G -->|no| X["dropped"]
    G -->|"yes: store.send(event)"| ST["SessionStore"]
    ST -->|"applies event"| R["sessionReducer<br/>membershipReducer and/or gameStateReducer<br/>robotPlaybackReducer (the playback queue)"]
    R -->|"new Session"| ST
    ST -->|"notifies subscribers"| UI["useSession<br/>React render"]
    ST -->|"playback.active, durationMs"| T["useRobotPlaybackTimer"]
    T -->|"advance, after the step duration"| ST
    UI -->|"playback.robots, active step"| BV["BoardViewport"]
    BV -->|"DOM changes"| CSS["CSS transitions and animations"]
    BV <-->|"reads DOM / writes transforms"| RAF["useBoardInteraction rAF loop<br/>camera, parallax, hover, ripple"]
    ST -->|"notifies subscribers"| K["keepInStep and keepSynced"]
    K -->|"sync-requested, registers-saved, clock-sampled"| ST
    K <-->|"clock.get, membership.get, game.updateRegisters / acknowledgement"| S
```

Rules that hold for every event:

- **Guard.** `subscribeToServerEvents` drops events while the socket is not connected. A game event reaches `gameStateReducer` only once the game state has an `assignment`; membership events do not need one.
- **One entry point.** Every change goes through `store.send`, which applies the reducer synchronously and then notifies subscribers in order. A subscriber may send events of its own; they queue.
- **Subscribers are the effect points.** `keepInStep` (clock sampling, register saving) and `keepSynced` (ask `membership.get` while `resyncing`) are store subscribers, started by `actions.watch()`. The reducers stay pure.
- **Robot actions and environment steps never reach the board directly.** They join the playback queue and are shown one at a time; the next hand waits until playback is idle.
- **The board is a pure output.** `BoardViewport` renders `playback.robots` and the active step. A move is set to its result when the step becomes active and animated by a CSS transition. The `useBoardInteraction` loop runs independently of server events.

Game events:

| Wire event | What the player sees |
| --- | --- |
| `cards.dealt` | New hand, held in `pendingHand` until playback is idle, then shown in `ProgrammingHand` |
| `program.timerChanged` | `ProgrammingCountdown`; also starts a `clock.get` sample |
| `cards.damageChanged` | Damage-card counts (spam, trojan horse, virus, worm) |
| `program.submitted` | Another player is marked as submitted |
| `program.finalized` | Everyone's locked-in registers, kept for the playback display |
| `game.registersChanged` | Another player's public registers in `OtherPlayersPanel` |
| `robot.actionResolved` | Queued; the robot moves or turns when its turn comes |
| `environment.stepResolved` | Queued; gears, conveyors, laser beams, checkpoint progress, energy |
| `game.decisionsChanged` | `PlayerInteractionConsole` (reboot facing, card choice); may queue a reboot animation |
| `upgrade.started`, `upgrade.playerDone` | `UpgradePanel` replaces the registers; others' done flags |
| `game.votesChanged` | `VoteControl` in the disconnect overlay |
| `game.playerLeft` | Player and robot removed |
| `game.playerConnectionChanged` | Connected flag, disconnect overlay |
| `game.won`, `game.aborted` | Victory effects, `GameOverBanner`, `FinalStandings`; or the aborted state |

Membership events:

| Wire event | What the player sees |
| --- | --- |
| `lobby.updated` | Player list in `WaitingLobby` |
| `game.started` | Switch to `ActiveGame` (see next section) |
| `game.assemblyUpdated` | `AssemblyScreen` seats; clears a stale error such as `ROSTER_CHANGED`; the wiring refreshes the saved-games list while browsing |
| `game.assemblyClosed` | The wiring refreshes the saved-games list |
| `game.adjourned` | Back to browsing; game state is reset |

Connection changes (`connect`, `disconnect`, `connect_error`) become `connected { recovered }`, `disconnected` and `connect-error`: the session resyncs (`membership.get`) unless a recovered game connection needs no reconciliation, and the game shows a reconnecting overlay.

### Lobby to game

```mermaid
sequenceDiagram
    participant UI as WaitingLobby
    participant A as lobby actions
    participant ST as SessionStore
    participant S as game-service
    UI->>A: start()
    A->>ST: command-started (busy)
    A->>S: lobby.start
    alt the broadcast arrives before the acknowledgement
        S-->>ST: game.started with initialization
        ST->>ST: membership in-game, game joined
        S-->>A: ack STARTED
        A->>ST: afterStart: nothing more, already in-game
    else the acknowledgement arrives first
        S-->>A: ack STARTED
        A->>ST: afterStart: sync-requested (resyncing)
        ST->>S: membership.get (sent by keepSynced)
        S-->>ST: IN_GAME with initialization
        ST->>ST: membership in-game, game joined
    end
    A->>ST: command-finished
    ST-->>UI: new Session: App renders ActiveGame
```

There are three routes into "in a game", and in each the session ends up `in-game` with the game state initialised from a snapshot:

| Route | Trigger | Path |
| --- | --- | --- |
| Broadcast | `game.started` arrives | The reducers move to `in-game`; the game reducer gets the initialisation |
| Acknowledgement first | `lobby.start` or `game.start` acknowledges `STARTED` before the broadcast | `afterStart` sends `sync-requested`, then the `membership.get` route below |
| Resync | `membership.get` answers `IN_GAME` (reconnect, reload, retry) | `membership-result`; the game reducer gets the initialisation |

A reopened game goes through an assembly first: `game.reopen` is acknowledged into `reopen-result` and the `in-assembly` status; `game.assemblyUpdated` keeps the seats current; `game.start` then follows the same three routes. Leaving uses a different command per place: `lobby.leave` in a lobby, `game.detach` in an assembly, `game.leave` in a game. `LEFT`, `DETACHED` or `GAME_NOT_FOUND` become `left`, which also resets the game state; any other outcome triggers a resync.

### Pixels to server

Only the setup screens and HUD components send commands. The board never does: pan, zoom, hover and ripples are local.

Setup and lobby commands (`application/`, sent through `runCommand` unless noted):

| User action | Component prop | Action | Wire command | Acknowledgement handled |
| --- | --- | --- | --- | --- |
| Open the lobby list, Refresh | `LobbyListScreen.onRefresh` | `lobby.list` (not through `runCommand`) | `lobby.list` | `LOBBIES_FOUND` fills the list; other outcomes set `listError` |
| Join | `LobbyListScreen.onJoin` | `lobby.join` | `lobby.join` | `LOBBY_JOINED` becomes `in-lobby`; other outcomes become an error text |
| Create | `LobbyListScreen.onCreate` | `lobby.create` | `lobby.create` | Same as join |
| Pick robot or colour | `RobotPicker.onSelect` | `lobby.selectRobot` (`resync-and-report-timeout`) | `lobby.selectRobot` | `ROBOT_SELECTED`, `COLOUR_TAKEN` (both update the lobby, the second also shows an error) |
| Start | `WaitingLobby.onStart` | `lobby.start` | `lobby.start` | `STARTED` or `NOT_A_MEMBER` resync; others show an error |
| Resume a game | `ResumableGamesScreen.onReopen` | `assembly.reopen` | `game.reopen` | `reopen-result` |
| Start a reopened game | `AssemblyScreen.onStart(absentUserIds)` | `assembly.start` | `game.start` with `{ absentUserIds }` | Same as `lobby.start`; `ROSTER_CHANGED` (attendance changed since the owner looked) shows an error |
| Leave | `onLeave`, `onBackOut` | `leave` | `lobby.leave`, `game.detach` or `game.leave` | `LEFT`, `DETACHED`, `GAME_NOT_FOUND` become `left` |
| (automatic) | none | `resync` | `membership.get` | Retried every 500 ms, up to 10 times, on `ALREADY_HAS_MEMBERSHIP` |

Game commands (`application/game/gameActions.ts`, exposed by `useGameConnection`):

| User action | Wire command | Local effect | Acknowledgement handled |
| --- | --- | --- | --- |
| Place, remove, move, clear, undo or redo a card | `game.updateRegisters` with the five register card ids | The reducer changes the registers at once; `registersUnsaved` stays true until the acknowledgement | `ACCEPTED` clears it; anything else shows an error |
| Submit the program | `program.submit` | `submit` event, then pending | Result event, or `submission-unknown` on timeout |
| Answer reboot decisions | `game.submitDecisions` | `submitting-decisions` | Failure shows an error; success arrives as `game.decisionsChanged` |
| Finish upgrading | `upgrade.done` | `upgrade-submit` | `upgrade-result` |
| Vote on a disconnect proposal | `game.vote` | None | Returns a boolean; the real state arrives as `game.votesChanged` |
| (automatic) | `clock.get` | Refines the local deadline from the round-trip midpoint | Retried up to three times |

Four patterns are used, and it helps to know which one a command follows:

1. **Acknowledgement-driven** (lobby and assembly commands, through `runCommand`): nothing changes locally until the acknowledgement arrives; `busy` disables the buttons meanwhile.
2. **Optimistic with reconciliation** (register edits): the reducer changes first and the server is told afterwards. If the acknowledgement is missing, a reconnect forces a resync instead of trusting the local state.
3. **Pending then confirmed** (submit, decisions, upgrade done): a local pending flag, resolved by the acknowledgement or the next server broadcast.
4. **Fire and observe** (vote): the acknowledgement is only a yes or no; the visible change comes from the broadcast.

All of them guard against stale answers with the session's `epoch`, which increases on every disconnect, and they ignore an answer that started in an earlier epoch.

### Disconnects and reconnects

- `disconnected` bumps the `epoch` and clears `busy`. Every status except `in-game` falls back to `resyncing`; `in-game` stays so the game keeps showing, with the reconnecting overlay.
- On `connected`, a game that was `in-game` with a recovered socket and no unsaved register edit just applies `reconnected` to the game. In every other case the session goes to `resyncing`, `keepSynced` calls `membership.get`, and an `IN_GAME` answer re-initialises the whole game state from the snapshot.
