# Client Refactor

This records the restructure of `apps/client/src` that mirrors the server's layering (`domain/ ← application/ ← transport/`). It describes what was wrong, what was decided and what moved. For how the client works now, read [client.md](client.md); for the details, read the code.

No wire names, no payloads and nothing in `packages/game-events` changed. The server needs no change.

## Before

```text
src/
  App.tsx  api.ts  membershipState.ts  robotSprites.tsx  ui-tokens.css
  useGameSocket.ts          socket creation + the 5 s acknowledgement timeout
  useMembershipConnection.ts   302 lines: lobby, assembly, resync, leave, listeners
  scenes/
    entry/                  lobby list, waiting lobby, assembly, robot picker, saved games
    active-game/
      useGameConnection.ts  274 lines: 19 listeners, clock, register saving, submit, vote
      gameState.ts          837 lines: reducer and state
      board/                model, scene, config, playback, assets
      components/           ~40 flat files: panels, cards, dialogs, SVGs
```

The folders were organised by screen, not by responsibility. The server protocol was spread over two hooks that also held state, timers and React effects.

Issues:

- **Listeners by hand.** 19 `socket.on`/`socket.off` pairs in the game hook and 7 in the membership hook. Forgetting one failed silently.
- **Three names for one event.** The wire name (`program.timerChanged`), a handler (`handleTimerChanged`) and a reducer event (`timer-changed`).
- **17 requests, 17 hand-written timeout and outcome paths.** A timeout means "the server may or may not have done it", and each request answered that differently.
- **Stale answers guarded by a `generation` ref** copied into every callback, and checked by hand.
- **Three routes from lobby to game** (start event, resync and join result), each setting up state slightly differently.
- **Membership phases did not match the server's outcomes**, so the mapping from `IN_ASSEMBLY` to a phase was knowledge held only in the hook.
- **Untestable without React.** Protocol logic lived in hooks, so only the reducers had unit tests (10 test files).
- **No enforced boundaries.** Any component could import the socket or the reducer.

## Design decisions

- **Layers as on the server.** `domain/` is pure state and reducers; `application/` holds the use cases; `transport/` is Socket.IO and HTTP; `ui/` is React; `wiring/`, `App.tsx` and `main.tsx` connect them. The import rules are enforced in `.oxlintrc.json`.
- **One `Session`, one pure `sessionReducer`.** Membership and game state sit together in a `SessionStore` outside React. Components read it through `useSession`.
- **One way to send a request.** `runCommand` sends it with the timeout and applies one `IfUnanswered` policy (`resync`, `resync-unless-in-game`, `report-timeout`, `resync-and-report-timeout`). The policy is a visible choice per request.
- **`epoch` replaces the generation refs.** It increments when the session is replaced, and answers from an older epoch are dropped in one place.
- **The wire name is the reducer event.** `ServerEvent` is built from `ServerToClientEvents`, so reducers match on `game.assemblyUpdated`, not on a client-side alias. Events the server did not send (button presses, clock samples) are separate `Local…Event` types.
- **`application/` owns the interfaces.** `Commands` and `Api` are declared in `application/` and implemented by `transport/`. `application/` never imports Socket.IO, so every use case is tested with a fake.
- **One subscription.** `transport/incoming.ts` listens with `onAny` and hands each event to the store. A table keyed on `keyof ServerToClientEvents` makes a new wire event a compile error until it is listed.
- **Folders by responsibility, then by feature.** `ui/game` is split into `board/`, `program/`, `players/`, `decisions/`, `upgrade/`, `completion/` and `leave/`.

Not done on purpose: no router or URL state, no classes, no split of `gameState.ts` (the reducer is the same size and shape; only its event names changed).

## What changed

### Moved without edits (paths only)

All of these are renames with at most a few import changes.

| From | To |
|---|---|
| `scenes/active-game/components/*` (panels, cards, dialogs, SVGs) | `ui/game/{program,players,decisions,upgrade,completion,leave}/` by feature, plus `Panel.tsx` in `ui/game/` |
| `scenes/active-game/board/*` (scene, config, math, laser, assets) | `ui/game/board/` |
| `components/BoardViewport`, `CheckpointPiece`, `LaserBeamPiece` | `ui/game/board/` |
| `components/GameMenu` | `ui/shared/` |
| `scenes/active-game/ActiveGame.{tsx,css}`, `hud-tokens.css` | `ui/game/` |
| `scenes/entry/*` (lobby, waiting lobby, assembly, picker, map panel, tokens) | `ui/setup/` |
| `scenes/entry/{Resumable,Past}GamesScreen` | `ui/saved-games/` |
| `scenes/entry/RobotPreview`, `robotPreviews`, `robotSprites.tsx` | `ui/shared/robots/` |
| `ui-tokens.css` | `ui/shared/` |
| `scenes/active-game/board/{boardModel,boardFromSnapshot,demoBoard,testBoards}` | `domain/game/board/` |
| `scenes/active-game/gameState.ts` and tests | `domain/game/` |
| `useGameSocket.ts` | `wiring/` |

### Renamed

| Old | New | Reason |
|---|---|---|
| `scenes/entry/LobbyScreen.tsx` | `ui/setup/LobbyListScreen.tsx` | It lists lobbies; `WaitingLobby` is the lobby itself. |
| `membershipState.ts` phases | `in-lobby`, `in-assembly`, `in-game`, … | They now match the server's membership outcomes. |
| `gameState.ts` events (`timer-changed`, `dealt`, `action`, …) | wire names (`program.timerChanged`, `cards.dealt`, …) | One name per event. |
| `robotPlayback.ts` | `domain/game/board/playback.ts` | See below. |
| `api.ts` | `transport/http.ts` | See below. |

### Split into several files

| Old | New |
|---|---|
| `useMembershipConnection.ts` (302) | `wiring/useMembershipConnection.ts` (147, the effect only), `application/session.ts` (state, reducer, store), `application/command.ts`, `application/actions.ts`, `application/lobby/lobbyActions.ts`, `application/assembly/assemblyActions.ts`, `application/leave.ts`, `application/resync.ts`, and the socket calls in `transport/` |
| `scenes/active-game/useGameConnection.ts` (274) | `application/game/gameActions.ts` (clock, register saving, submit, decisions, upgrade, vote), `transport/incoming.ts` (the 19 listeners become one), `transport/commands.ts`, and `ui/game/useGameConnection.ts` (21 lines) |
| `robotPlayback.ts` (531) | `domain/game/board/playback.ts` (pure steps and timing) and `ui/game/board/useRobotPlayback.ts` (the React timer) |
| `scenes/active-game/components/useGameKeybinds.ts` | `ui/game/program/useGameKeybinds.ts` (the hook) and `ui/shared/keybinds.ts` (the `KEYBINDS` list), so the shared `GameMenu` does not import from `ui/game` |

### Merged

| Old | New |
|---|---|
| `scenes/entry/mapIcon.ts` and `api.ts` | `transport/http.ts`, exposed to `ui/` as `api.mapIconUrl` through the `Api` interface in `application/api.ts` |
| 17 per-request timeout blocks | `transport/commands.ts` (one function per request, one timeout constant) |
| The three lobby-to-game routes | One path through `application/session.ts` |

### New

- `application/`: `session.ts`, `command.ts`, `commands.ts` and `api.ts` (the interfaces), `actions.ts`, `leave.ts`, `resync.ts`, the lobby, assembly and game actions, and `testSupport.ts` (fakes).
- `transport/`: `socket.ts`, `commands.ts`, `incoming.ts`, `http.ts`.
- `domain/serverEvent.ts`: the `ServerEvent` type.
- `ui/shared/useSession.ts`, `ui/shared/keybinds.ts`.
- 10 new test files, so 20 in total (315 tests). All of `application/` and `transport/` is tested without React or a socket.
- Lint rules for the import directions.

### Removed

`useMembershipConnection.ts` and `useGameConnection.ts` in their old form, the generation refs, the per-event `handleX` functions and the `scenes/` folder.

E2E tests changed only in import paths, except `pit.e2e.ts`, which now marks real CSS transitions so it no longer races its fake clock, and `reconnection.e2e.ts`, which no longer needs its hack that pauses React rendering, because network events now reach a store outside React.

## Adding a feature: old and new

The board pipeline (snapshot, board model, recipes, sprites, scene) was moved, not redesigned. What changed is how server events and requests reach it.

### A new obstacle (a tile type)

The tile type comes from the server and `packages/game-events`. On the client:

| Step | Old path | New path |
|---|---|---|
| Map the tile into the board model | `scenes/active-game/board/boardFromSnapshot.ts`, `boardModel.ts` | `domain/game/board/boardFromSnapshot.ts`, `boardModel.ts` |
| Add a sprite and a recipe | `scenes/active-game/board/boardConfig.ts`, `assets/*.hbls` | `ui/game/board/boardConfig.ts`, `assets/*.hbls` |
| If it acts during the round (a new `environment.stepResolved` kind) | `board/robotPlayback.ts` | `domain/game/board/playback.ts` |

The steps are the same. The mapping is now in `domain/` and has no dependency on React or the renderer. The old reducer events and listeners are not touched, because `environment.stepResolved` already exists.

### A new card

The instruction comes from the server. Add its label and icon to `cardPresentation` in `ui/game/program/cardInstructions.ts` (before: `scenes/active-game/components/`), with the SVG beside it. `cardPresentation` is a `Record<Instruction, …>`, so the compiler lists what is missing. If the card moves the robot in a new way, also teach `playback.ts` its timing.

### A new server event (what changed most)

Say a new obstacle sends `robot.slipped`.

| | Old | New |
|---|---|---|
| Wire type | `packages/game-events` | `packages/game-events` |
| Subscribe | In `useGameConnection.ts`: import the payload type, write `handleSlipped`, add `socket.on`, add `socket.off`. Forgetting one fails silently. | Add `'robot.slipped': true` to `serverEventNames` in `transport/incoming.ts`. It does not compile until you do. |
| Name the event | Invent `'slipped'` in the `GameStateEvent` union | Nothing: the event is `ServerEvent<'robot.slipped'>` |
| Reducer | Add a `case 'slipped'` in `gameState.ts` | Add a `case 'robot.slipped'` in `domain/game/gameState.ts` |
| Test | A reducer test | A reducer test; the delivery is already covered by `incoming.test.ts` |

### A new request to the server

Say `robot.rewind`.

- **Old:** write a callback in a hook with `socket.timeout(...).emit`, copy the `generation` check, decide by hand what a timeout means and what each outcome does.
- **New:** add one function to `transport/commands.ts` and the `Commands` interface; write the use case in `application/` with `runCommand` and an `IfUnanswered` policy; call it from the component through `useSession`. The fake `Commands` in `testSupport.ts` tests it without a socket.
