# Client Architecture

This document explains how `apps/client` works today: where state lives, how server events turn into pixels, and where to look when you need to change something. It describes the code as it is, not as it should be. Suggestions for restructuring are in [client-refactor-proposal.md](client-refactor-proposal.md).

For the wire protocol (event names, payloads, acknowledgements) see [communication.md](../communication/communication.md). For the system-level picture see [architecture.md](architecture.md).

## Contents

1. [Mental model](#mental-model)
2. [Code map](#code-map)
3. [Layer 1: socket](#layer-1-socket)
4. [Layer 2: membership (lobby and session)](#layer-2-membership-lobby-and-session)
5. [Layer 3: game state](#layer-3-game-state)
6. [Robot playback](#robot-playback)
7. [Board rendering](#board-rendering)
8. [HUD and input](#hud-and-input)
9. [Styling](#styling)
10. [Testing](#testing)
11. [Where do I look for...](#where-do-i-look-for)
12. [Existing documentation: coverage and gaps](#existing-documentation-coverage-and-gaps)

## Mental model

The client is a thin, stateful view of the `game-service`. There is no router and no global store. Three ideas explain almost everything:

1. **One socket, two reducers.** A single Socket.IO connection feeds two pure reducers: `membershipReducer` (am I browsing, waiting in a lobby, in a game?) and `gameStateReducer` (everything about the running game). Hooks wrap the reducers and translate between socket events and reducer events.
2. **The server is authoritative and fast; the client replays.** The server resolves a whole round of robot actions immediately and emits them as `robot.actionResolved` and `environment.stepResolved` events. The client puts them in a queue and plays them back on timers so the player can follow what happened.
3. **The board is DOM, not canvas.** The board is built from absolutely positioned `<div>` and `<svg>` elements stacked in layers. Parallax, zoom and hover effects are produced by an imperative animation loop that writes CSS properties directly.

```mermaid
flowchart TB
    subgraph Server
        GS[game-service]
    end

    subgraph "Layer 1 - transport"
        SOCK["useGameSocket<br/>status + socket instance"]
    end

    subgraph "Layer 2 - session"
        MC["useMembershipConnection<br/>lobby / membership commands"]
        MR["membershipReducer<br/>(membershipState.ts)"]
    end

    subgraph "Layer 3 - game"
        GC["useGameConnection<br/>12 socket listeners, submit, vote,<br/>clock sampling, register sync"]
        GR["gameStateReducer<br/>(gameState.ts)"]
        PB["robotPlaybackReducer<br/>(board/robotPlayback.ts)"]
    end

    subgraph "View"
        APP[App.tsx - picks screen]
        ENTRY["scenes/entry<br/>lobby UI"]
        AG["ActiveGame.tsx<br/>HUD + board"]
        BV["BoardViewport<br/>+ useBoardInteraction"]
    end

    GS <-->|Socket.IO| SOCK
    SOCK --> MC
    MC --> MR
    MC -->|owns| GC
    GC --> GR
    GR --> PB
    MR --> APP
    GR --> APP
    APP --> ENTRY
    APP --> AG
    AG --> BV
```

This matches the C4 component diagram in [figures/component-client.puml](figures/component-client.puml): "Session Controller" is `useMembershipConnection`, "Game Controller" is `useGameConnection`, "Board Presentation" is `BoardViewport` and the board pipeline.

## Code map

All paths are relative to `apps/client/`.

```text
index.html, vite.config.ts            Vite SPA; /socket.io is proxied to game-service in e2e runs
src/
  main.tsx                            React root, imports index.css
  App.tsx                             Chooses what to render from membership + game state (99 lines)
  index.css, ui-tokens.css            Global styles; imports @robo-rally/theme tokens
  useGameSocket.ts                    Creates the socket, tracks connection status (61)
  useMembershipConnection.ts          Lobby/session commands; owns useGameConnection (195)
  membershipState.ts                  MembershipState + membershipReducer (61)
  scenes/
    entry/                            Lobby UI: EntryScreen, LobbyScreen, WaitingLobby,
                                      LobbyMapPanel, RobotPicker, RobotPreview, robotPreviews.ts
    active-game/
      ActiveGame.tsx                  The game screen (222) - composes panels + board
      ActiveGame.css                  Styles for most of the HUD (733 lines)
      hud-tokens.css                  HUD design tokens
      useGameConnection.ts            Socket listeners + side effects for the game (216)
      gameState.ts                    ClientGameState, ~30 events, reducer, selectors (647)
      gameState.test.ts               Reducer tests (1089 lines)
      publicRegisters.test.ts
      board/                          Everything that turns state into a picture
        boardFromSnapshot.ts          wire Board -> BoardRenderModel
        boardModel.ts                 BoardRenderModel, cell/tile types, validation (357)
        boardConfig.ts                BOARD_CONFIG, BOARD_COMPONENTS, BOARD_RECIPES (220)
        boardScene.ts                 BoardRenderModel -> layered BoardScene (134)
        boardMath.ts                  Pure camera/parallax/ripple math
        useBoardInteraction.ts        Camera, hover, ripple, parallax loop (495)
        robotPlayback.ts              Playback reducer + timer hook + timings (269)
        demoBoard.ts                  Fixed board used by unit tests and the harness
        assets/*.hbls                 SVG sprite sheets (antenna, gears, conveyors, ...)
        BoardViewport.css
      components/
        BoardViewport.tsx             Renders the scene, robots, checkpoints, victory (427)
        RegisterPanel, ProgrammingHand, PlayerPanel, OtherPlayersPanel,
        ProgrammingCountdown, CheckpointProgress, FinalStandings, GameOverBanner,
        GameMenu, DraggedCard, LeaveGameButton, Panel, ...
        useCardDrag.ts, useGameKeybinds.ts, cardMotion.ts, cardInstructions.ts
tests/                                Playwright e2e + fixtures (see Testing)
```

Large files worth knowing by size: `gameState.ts` (647), `useBoardInteraction.ts` (495), `BoardViewport.tsx` (427), `boardModel.ts` (357), `ActiveGame.css` (733).

## Layer 1: socket

[src/useGameSocket.ts](../../apps/client/src/useGameSocket.ts) creates the Socket.IO client and exposes a `status`: `connecting | connected | connection-error | unauthenticated | disconnected`. Authentication is by session cookie only (the BFF design); an unauthenticated connection is reported as `unauthenticated` and the UI sends the user to the login page.

`ACKNOWLEDGEMENT_TIMEOUT_MS` (5000) is the timeout used for every `emit` that expects an acknowledgement. Commands use `socket.timeout(...).emit(..., cb)` or `emitWithAck`.

## Layer 2: membership (lobby and session)

[src/membershipState.ts](../../apps/client/src/membershipState.ts) holds a small state machine:

```mermaid
stateDiagram-v2
    [*] --> resyncing
    resyncing --> browsing: membership.get = NO_MEMBERSHIP
    resyncing --> waiting: membership.get = IN_LOBBY
    resyncing --> joined: membership.get = IN_GAME
    resyncing --> sync_failed: timeout / other outcome
    browsing --> joining: lobby-requested (create / join)
    joining --> waiting: LOBBY_JOINED
    joining --> browsing: rejected (error shown)
    waiting --> joined: game.started
    joining --> joined: game.started
    waiting --> browsing: left
    joined --> browsing: left
    browsing --> resyncing: connect (not recovered) / timed-out command
    waiting --> resyncing: connect (not recovered) / timed-out command
    joined --> resyncing: connect without recovery
```

A `disconnect` moves every state except `joined` to `resyncing`; `joined` stays put so the game screen can show its reconnecting overlay instead of flashing back to the lobby. Statuses are `resyncing | browsing | joining | waiting | joined | sync-failed` (`sync-failed` is reached from `resyncing` on timeout or an unexpected result).

[src/useMembershipConnection.ts](../../apps/client/src/useMembershipConnection.ts) is the imperative shell around it:

- It composes `useGameSocket` and `useGameConnection`, so the game connection lives above the screens and survives navigation.
- Its `dispatch` is also an effect point: `game-started` and `membership-result` with `IN_GAME` call `initialize(...)` on the game connection, and `left` or `NO_MEMBERSHIP` reset the game state.
- Commands: `membership.get`, `lobby.list`, `lobby.create`, `lobby.join`, `lobby.start`, `lobby.leave`, `lobby.selectRobot`, `game.leave`. Each goes through a `run()` wrapper that sets `pending`, enforces the timeout, and drops results that are stale.
- Listens to `connect`, `disconnect`, `game.started`, `lobby.updated`.
- Stale-result protection uses a `generation` counter and ref-mirrored state: a result is only applied if the generation it started under is still current. This pattern recurs in `useGameConnection`.
- When the membership says "in a game", it calls `game.initialize(result)` which dispatches `joined` to the game reducer.

[src/App.tsx](../../apps/client/src/App.tsx) is the "router": if the membership is `joined` (or `resyncing`) and the game has an assignment, render `ActiveGame`; otherwise render `EntryScreen` with `LobbyScreen` (browse/create/join) or `WaitingLobby` (with `LobbyMapPanel` and `RobotPicker`), or a "Restoring session" placeholder.

## Layer 3: game state

### The state

`ClientGameState` ([gameState.ts](../../apps/client/src/scenes/active-game/gameState.ts)) groups into:

| Group | Fields |
| --- | --- |
| Connection | `connected`, `connectionGeneration`, `error`, `aborted` |
| Identity and roster | `assignment`, `players`, `checkpointCount`, `proposals` (disconnect votes), `winner` |
| Phase and timer | `phase`, `programmingTimer`, `paused` |
| Board and playback | `board` (render model), `playback` (playback state), `playbackRegisters`, `playbackProgram` |
| My programming | `hand`, `registers`, `registersPast`, `registersFuture` (undo/redo), `handVersion`, `handReady`, `pendingHand`, `submission` |

### Wire event to reducer event

`useGameConnection` registers one handler per server event. Each handler wraps the payload into a `GameStateEvent` and calls `dispatch`.

| Socket event | `GameStateEvent` | Main effect |
| --- | --- | --- |
| (ack of `membership.get`) | `joined` | Replace state from the full snapshot; build board and playback state |
| `cards.dealt` | `dealt` | New hand; held in `pendingHand` until previous playback finishes |
| `program.finalized` | `program-finalized` | Locked-in registers for everyone, kept for playback display |
| `program.timerChanged` | `timer-changed` | Update `programmingTimer`; triggers a clock sample |
| `program.submitted` | `program-submitted` | Mark another player as submitted |
| `game.registersChanged` | `registers-changed` | Public view of another player's registers |
| `robot.actionResolved` | `action` | Enqueue in playback |
| `environment.stepResolved` | `environment` | Enqueue in playback (gears, checkpoints) |
| `game.votesChanged` | `votes-changed` | Disconnect-vote proposals |
| `game.playerLeft` | `player-left` | Remove player and robot, update playback |
| `game.playerConnectionChanged` | `player-connection-changed` | Connected flag |
| `game.won` / `game.aborted` | `won` / `aborted` | End of game |
| `connect` / `disconnect` / `connect_error` | `reconnected` / `disconnected` / `connect-error` | Connection overlay and error text |

Local-only events: `place`, `remove`, `move`, `clear`, `undo`, `redo` (editing registers), `submit`, `result`, `submission-unknown` (submission lifecycle), `advance`, `complete` (playback ticks), `reset`, `error`.

### Side effects that live inside `dispatch`

[useGameConnection.ts](../../apps/client/src/scenes/active-game/useGameConnection.ts) is not just a listener table. Its `dispatch` runs the reducer and then performs three side effects based on the event:

1. **Event-time state.** `current` (a ref) is written synchronously before `setState`, so `submit()` and other callbacks see the newest state even before React re-renders.
2. **Clock sampling.** When the programming timer starts or changes, `clock.get` is called (up to three attempts) and the round-trip midpoint is used to convert the server deadline to a local `performance.now()` deadline (`localDeadline`). This is what makes the countdown correct despite clock skew.
3. **Register sync.** After any register edit event, the full register selection is sent via `game.updateRegisters`. While in flight `uncertainRegisters` is true. If the ack fails the user sees an error and, on reconnect, the saved selection is restored.

### Submission and reconnect

- `submit()` builds a payload with `createSubmission`, dispatches `submit` (`submission: 'pending'`), then waits for the acknowledgement. A timeout becomes `submission-unknown`, which makes the UI show an uncertain state and resolves on the next server message.
- On `connect`, if `socket.recovered` (Socket.IO connection state recovery) and no register update is uncertain, the client just dispatches `reconnected`. Otherwise membership goes back to `resyncing` and calls `membership.get`, which returns a full snapshot (`joined`). See the reconnect figures in [communication/figures](../communication/figures/).

## Robot playback

The server does not wait for animations. A round of five registers for several robots arrives as a burst of events. The client must show them one at a time, in order, and must not let the next hand appear before the player has seen what happened.

[board/robotPlayback.ts](../../apps/client/src/scenes/active-game/board/robotPlayback.ts) contains a nested reducer, `robotPlaybackReducer`, held inside `ClientGameState.playback`:

| Field | Meaning |
| --- | --- |
| `robots` | What is on screen (`DisplayRobot`: position, accumulated angle, optional `phase`) |
| `pending` | Queued actions, each with precomputed `phases` (for pit reboots) |
| `active` | The action currently being shown |
| `phases` | Remaining sub-steps of the active action; first is showing |
| `checkpoints` | Per-player progress, revealed only when the matching `CHECKPOINTS` step is reached |

Events: `enqueue`, `advance` (timer tick), `complete`, `finish` (fast-forward everything), `reset`, `remove` (a player left).

```mermaid
sequenceDiagram
    participant S as game-service
    participant U as useGameConnection
    participant G as gameStateReducer
    participant P as robotPlaybackReducer
    participant T as useRobotPlaybackTimer
    participant B as BoardViewport

    S->>U: robot.actionResolved (x many, burst)
    U->>G: action
    G->>P: enqueue
    P-->>G: active = first, pending = rest
    G-->>B: playback.robots (new positions)
    B->>B: CSS transition animates the move
    T->>T: setTimeout(duration of active action / phase)
    T->>G: advance
    G->>P: advance
    alt phases left (pit reboot)
        P-->>B: next phase (enter / fall / respawn)
    else none left
        P->>P: startNext (applies CHECKPOINTS silently, skips empty steps)
        P-->>B: next action or active = null
    end
    Note over G: When playback is idle, pendingHand becomes the active hand
```

Details that are easy to miss:

- Positions are set to the action's **result** when the action becomes active; the visible motion is a CSS transition over `ROBOT_MOVE_DURATION_MS` (600), `ROBOT_TURN_DURATION_MS` (300). The timer only paces the queue.
- Pit reboots become three phases (`pit-enter`, `pit-fall`, `pit-respawn`) per reboot, so one action can take several timer ticks. Other robots that reboot later in the same action stand still (`waiting`).
- Environment steps and robot actions share one queue and are told apart with `'kind' in action` (environment steps carry `kind`: `GEARS`, `CHECKPOINTS`).
- `prefers-reduced-motion` shortens every duration and skips phases.
- `pendingHand`, `handReady` and `finishPreviousRound` in `gameState.ts` coordinate the next hand with playback. This is the subtlest part of the reducer and the best-covered by tests in `gameState.test.ts`; read the tests before changing it.

## Board rendering

The board pipeline is a chain of pure transforms followed by one imperative component.

```mermaid
flowchart LR
    W["Wire Board<br/>(game-events)"] -->|boardFromSnapshot.ts| M["BoardRenderModel<br/>cells: tile, walls,<br/>checkpoint, reboot"]
    M -->|boardScene.ts + recipes| SC["BoardScene<br/>planes[layer] pieces,<br/>holes, tiles"]
    CFG["boardConfig.ts<br/>BOARD_CONFIG<br/>BOARD_COMPONENTS<br/>BOARD_RECIPES"] --> SC
    SC --> V["BoardViewport.tsx<br/>DOM / SVG"]
    R["playback.robots"] --> V
    V --> I["useBoardInteraction<br/>rAF loop: camera, parallax,<br/>hover, ripple"]
```

1. **`createBoardFromSnapshot`** maps the server's tile list into a `BoardRenderModel`: a flat array of `BoardCell` (tile type, walls on four sides, optional `checkpointNumber`, optional `reboot`), plus the antenna. Cell assignment is validated (no double assignment, in-bounds).
2. **`boardConfig.ts`** is the design data. `BOARD_RECIPES` says which "slices" (a visual component on a layer 0..13) each tile type is made of. A gear is a stack of seven sprite layers; a pillar is a 14-layer stack; an empty tile is ground plus surface. `BOARD_COMPONENTS` gives each slice its sprite, width and CSS class. `validateBoardRendering` runs at import time and throws if the config is inconsistent.
3. **`createBoardScene`** applies recipes to every cell and groups the resulting pieces by layer into `planes`. Walls become edge slices per side; a tile with four walls is a pillar; holes become a separate list rendered with depth steps.
4. **`BoardViewport`** renders each plane as a `div.board-plane` with `zIndex = layer`. Inside a plane are `BoardPiece`s (SVG `<use>` of an inlined sprite, or a styled `div`), checkpoint pieces, robot slices (a robot is up to eight stacked sprite layers, one per plane from 3 up) and victory effects. Sprite sheets (`assets/*.hbls`) are imported with `?raw` and injected as hidden SVG `<symbol>` definitions.
5. **`useBoardInteraction`** runs in a `useLayoutEffect`. It queries the DOM for `[data-board-height][data-board-tile]`, builds a runtime table of parts, and in a `requestAnimationFrame` loop updates the canvas transform (pan and zoom), and sets CSS custom properties on each part for parallax, hover lift and click ripples. It also handles pointer, wheel and keyboard input, and glides the camera to a `focus` tile.

Consequence: the `data-board-*` attributes written by `BoardViewport` are an **implicit contract** with `useBoardInteraction` and with the e2e tests (`board.e2e.ts` queries them heavily).

`boardMath.ts` holds the testable pure maths (`tileCentre`, `parallaxOffset`, `cellAtPoint`, `zoomAround`, `rippleHeight`, `holeProfile`, ...).

## HUD and input

[ActiveGame.tsx](../../apps/client/src/scenes/active-game/ActiveGame.tsx) receives the entire `useGameConnection` result as a prop and derives view data inline (who is "me", other players, standings, whether the user can program, whether to show the disconnect overlay, ...). It then lays out:

- `BoardViewport` with `playback.robots`, a `focus` tile and a `celebration` when someone has won
- `RegisterPanel` (my five registers, with `ProgrammingCountdown`) and `ProgrammingHand` (my cards)
- `PlayerPanel` and `OtherPlayersPanel` (roster, checkpoint progress, others' public registers, playback highlights)
- `GameMenu` (keybinds, leave), `GameOverBanner`, `FinalStandings`, `VoteControl` for the disconnected-player vote

Input helpers: `useCardDrag` (pointer drag between hand and registers, with `cardMotion.ts` for transfer animation), `useGameKeybinds` (keyboard shortcuts for placing, undoing and submitting). Card labels and icons live in one map, `cardInstructions.ts`.

## Styling

Plain CSS, no CSS-in-JS or modules. Tokens come from three levels: the shared `@robo-rally/theme` package (`tokens.css`, `board-background.css`), `ui-tokens.css` (global), and scene-specific token files (`hud-tokens.css`, `entry-tokens.css`). `ActiveGame.css` (733 lines) styles most of the HUD components; only `OtherPlayersPanel`, `GameMenu` and `FinalStandings` have their own CSS file. The board has `BoardViewport.css` next to the pipeline code.

## Testing

| Kind | Command | What it covers |
| --- | --- | --- |
| Unit (vitest) | `pnpm --filter @robo-rally/client test:unit` (`test` runs unit plus `test:browser`) | Reducers (`gameState.test.ts`, `robotPlayback.test.ts`, `membershipState.test.ts`), board model/scene/math, `BoardViewport.test.tsx`, entry components |
| Type check | `pnpm --filter @robo-rally/client typecheck` | `tsc -b` |
| E2E, fixture server | `playwright test` (`playwright.config.ts`) | Browser plus a **fake** Socket.IO server (`tests/socket-server.ts`, driven by `game-fixture.ts` and `game-fixture-data.ts`); deterministic, scripted server messages. Most UI behavior is tested here (`active-game.e2e.ts` is 989 lines). |
| E2E, real service | `playwright.membership.config.ts` | Spawns the real `game-service` (`real-game-fixture.ts`, `deterministic-random.mjs`): `membership`, `reconnection`, `rounds`, `pushing-multiplayer`, `winning` |
| Board harness | `tests/board-harness.html/.tsx` | Renders `BoardViewport` with `DEMO_BOARD`, `DEMO_ROBOTS` and `useRobotPlayback`, no server; used by `board.e2e.ts` |

Remember that `packages/game-events` must be built (`pnpm build` in that package) before the game-service tests, and that e2e tests that use the real service need a built `game-service` (`dist/main.js`) and `mkcert`.

The reducers are pure and the best-tested part. The hooks (`useGameConnection`, `useMembershipConnection`) are only covered indirectly through e2e.

## Where do I look for...

| I want to change/understand... | Start here |
| --- | --- |
| Which screen is shown | `App.tsx`, `membershipState.ts` |
| A lobby command or its error text | `useMembershipConnection.ts`, `App.tsx` (`errorMessage`) |
| How a server event changes game state | `useGameConnection.ts` handler, then `gameStateReducer` in `gameState.ts` |
| Register editing, undo/redo | `placeCard`, `removeCard`, `moveCard` in `gameState.ts`; `useCardDrag.ts` |
| When the next hand appears | `activateHand`, `adoptPendingHand`, `finishPlayback`, `finishPreviousRound` in `gameState.ts` |
| Robot animation timing | `robotPlayback.ts` constants, `BoardViewport.css` |
| A new tile type | Wire type in `game-events`, `boardFromSnapshot.ts`, `boardModel.ts` (tile union and assignments), `boardConfig.ts` (component + recipe), `assets/*.hbls`, `BoardViewport.tsx` sprite list |
| A new environment step (e.g. lasers) | `EnvironmentStepResolved` in `game-events`, `robotPlayback.ts` (`'kind'` branches), `gameState.ts` (`environment` event) |
| Camera, zoom, hover, parallax | `useBoardInteraction.ts`, `boardMath.ts`, `BOARD_CONFIG` |
| Countdown accuracy | `sampleClock` in `useGameConnection.ts`, `ProgrammingCountdown.tsx` |
| Winner, game over | `won` event in `gameState.ts`, `GameOverBanner`, `FinalStandings`, victory parts of `BoardViewport.tsx` |
| Colours and spacing | `@robo-rally/theme`, `ui-tokens.css`, `hud-tokens.css`, `entry-tokens.css` |

## Existing documentation: coverage and gaps

| Document | What it gives you for the client | Gap |
| --- | --- | --- |
| [architecture.md](architecture.md) | One paragraph on the client in the system view | "Component View: `client`" was `TODO` (now links the figure and this document) |
| [figures/component-client.puml](figures/component-client.puml) | Four-box C4 component view: UI, Session Controller, Game Controller, Board Presentation | Names do not match code names; does not show the playback queue or the board pipeline |
| [communication.md](../communication/communication.md), [asyncapi.yaml](../communication/asyncapi.yaml) | Authoritative protocol, lifecycle, reconnect, voting | Says nothing about what the client does with the events (queueing, deferral of the next hand) |
| [game_model_UML.md](../game_model_UML.md) | Notes on client playback of pushes and effect timing | Scattered; no overview |
| [user-stories.md](../user-stories.md) | Client user stories | Not linked to code or tests |
| `README.md` (root) | Commands | No client section; there is no `apps/client/README.md` |

This document fills the main gap. Keeping it accurate after the refactor is part of the refactor.
