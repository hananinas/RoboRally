# Client Refactor Proposal

Goal: make `apps/client` easy to understand, maintain and demonstrate, without changing behavior. Read [client.md](client.md) first; this document assumes its vocabulary.

## What is actually wrong

The client does not have an unreasonable design. Pure reducers, an authoritative server and a playback queue are sound choices, and the reducers are well tested. The "chaotic" impression comes from **where things live and how much each file does**.

| # | Observation | Evidence | Cost |
| --- | --- | --- | --- |
| 1 | `gameState.ts` mixes five concerns: state types, connection errors, register editing (place/move/undo/redo), hand lifecycle (`pendingHand`, `handReady`, `finishPreviousRound`) and selectors | 647 lines, ~30 event types, a 1089-line test file | Hard to find anything; hard to explain in a walkthrough |
| 2 | `useGameConnection` is a listener table plus three side-effect systems hidden inside `dispatch` (clock sampling, register sync, local deadline) | 216 lines; 12 hand-written `on`/`off` pairs | Behavior is only visible by reading the whole function; no unit test is possible |
| 3 | `useMembershipConnection` and `useGameConnection` re-implement the same pattern (`current` ref + `setState`, `generation` counter, timeout-wrapped emits) | See `run()` and `dispatch` in both | Two places to fix when the pattern needs to change |
| 4 | `robotPlayback.ts` in `board/` is not about the board: it holds domain types, the playback reducer, timing constants and two React hooks. `useRobotPlayback` is used only by the test harness | 269 lines | State logic is buried in a rendering folder |
| 5 | Environment steps and robot actions are told apart with `'kind' in action` in ten places | `robotPlayback.ts` (7), `ActiveGame.tsx` (2), `gameState.ts` (1) | Every new environment step (lasers are coming) touches all of them |
| 6 | `ActiveGame.tsx` takes the whole hook result as a prop and computes view data inline; `App.tsx` builds picker props and owns the error-text map | 222 and 99 lines | Components cannot be shown or tested alone |
| 7 | Cross-folder coupling: `entry/robotPreviews.ts` imports assets from `active-game/board/assets`; `BoardViewport` imports from `entry/`; `EntryScreen` imports `GameMenu` from `active-game`; `App.tsx` imports an error constant from `gameState.ts` | See imports | Folders do not mean anything; `scenes/entry` and `scenes/active-game` are not independent |
| 8 | `BoardViewport.tsx` contains eight components and style helpers; `ActiveGame.css` (733 lines) styles components that live in other files | 427 and 733 lines | Finding the style for a component requires searching |
| 9 | `useBoardInteraction.ts` is one 400-line effect; it finds its inputs by `querySelectorAll('[data-board-height][data-board-tile]')` and attribute strings are repeated between it, `BoardViewport` and the e2e tests | 495 lines | Fragile and invisible contract |
| 10 | Naming leaks: `testTank1..8` in production code; `boardModel.ts` mixes types, a builder and a config validator; stray formatting (trailing spaces, inconsistent object style) | See files | Reads as unfinished |
| 11 | Hooks cannot be unit tested: the vitest setup has no DOM environment (only `renderToStaticMarkup`), so hook behavior is covered only by Playwright | `BoardViewport.test.tsx` | Refactoring hooks is risky |
| 12 | No documentation of the client (fixed by `client.md`) and no way to show the board or HUD without a running server except the test harness | `architecture.md` "TODO" | Hard to demo |

## Principles

- **No behavior changes.** The existing tests (187 unit tests plus both Playwright configs) are the safety net. Reducer event names and payloads stay stable until the very end.
- **Moves before rewrites.** A pure `git mv` commit with import updates is cheap to review and keeps history. Do not mix moves with edits.
- **Extract pure logic from hooks.** Hooks stay thin wrappers around functions that can be unit tested with no DOM.
- **Folder = concept.** A newcomer should be able to follow the data flow by opening folders in order.
- **Reuse before adding.** Prefer one small shared helper over adding abstractions, and only where observation 3 shows real duplication.

## Target structure

The layout mirrors the order of the data flow, which is also the order for a code walkthrough.

```text
src/
  app/
    App.tsx, main.tsx, errors.ts        error text map; USER_ALREADY_IN_GAME_MESSAGE lives here
  connection/
    useGameSocket.ts
    request.ts                          one ack helper: emit + timeout + stale-guard
    useEventState.ts                    "reducer + current ref" used by both state layers
  membership/
    membershipState.ts, useMembershipConnection.ts
    screens/                            EntryScreen, LobbyScreen, WaitingLobby, RobotPicker, ...
  game/
    state/
      types.ts                          ClientGameState, GameStateEvent
      gameReducer.ts                    composes the pieces below, same event names
      registers.ts                      placeCard, removeCard, moveCard, undo/redo
      hand.ts                           pendingHand / handReady lifecycle
      selectors.ts                      canProgram, getOtherPlayers, getFinalStandings, createSubmission
    connection/
      useGameConnection.ts              composes the hooks below, returns the same shape
      gameEvents.ts                     table: socket event -> GameStateEvent
      useProgrammingClock.ts            sampleClock + localDeadline
      useRegisterSync.ts                game.updateRegisters + uncertainRegisters
    playback/
      steps.ts                          PlaybackStep union (robot-action | gears | checkpoints | ...)
      playbackReducer.ts                pure; no React
      timings.ts                        ROBOT_MOVE_DURATION_MS, ...
      usePlaybackTimer.ts
    ui/
      ActiveGame.tsx, useActiveGameView.ts
      registers/, hand/, players/, menu/, endgame/   each with its own .tsx + .css
  board/
    model/    boardTypes.ts, boardModel.ts, validateBoardConfig.ts, boardFromSnapshot.ts
    scene/    boardConfig.ts, boardScene.ts
    view/     BoardViewport.tsx, BoardPiece.tsx, RobotPiece.tsx, VictoryEffects.tsx,
              CheckpointPiece.tsx, boardPieceStyle.ts
    interaction/  useBoardInteraction.ts, boardMath.ts, boardDataAttributes.ts
    assets/
  shared/
    robots/     robotPreviews.ts, RobotPreview.tsx, sprite assets used by lobby and board
    GameMenu/
    theme/      ui-tokens.css, hud-tokens.css, entry-tokens.css
```

`board/` has no dependency on `game/` or `membership/`: it takes a `BoardRenderModel` and `DisplayRobot[]` and renders. That is what makes it showable on its own.

## Phases

Each phase is one or a few small PRs and leaves `main` green. Run `pnpm --filter @robo-rally/client test:unit`, `typecheck`, `lint` and both Playwright configs after each.

### Phase 0: baseline and agreement

1. Get all tests green on a clean checkout and record the commands in the PR description.
2. Agree on the target structure with the team (this document is the proposal).
3. Decide ordering with open work. Branches that touch these files will conflict with the moves. At the time of writing, `sprite/laser` changes `BoardViewport.tsx`, `boardModel.ts`, `boardConfig.ts`, `boardScene.ts`, `boardFromSnapshot.ts`, `robotPlayback.ts` and `gameState.ts` (about 500 added lines, mostly new files). Merge it first or rebase it after Phase 1; announce a short freeze on client moves.

### Phase 1: pure moves, splits without logic change

- `git mv` files into the target folders; update imports. No other edit.
- Split `BoardViewport.tsx` into one file per component (`BoardPiece`, `RobotPiece`, `VictoryGlow`, `VictoryBurst`, `VictoryLabel`) and move `pieceStyle`, `holeColour`, `wallJoins` next to them.
- Split `ActiveGame.css` so each component has its own CSS file; keep selectors identical.
- Split `boardModel.ts` into types, builder and validator.
- Move shared robot preview code and `GameMenu` to `shared/` to remove the cross-scene imports (observation 7).
- Rename `testTank*` to `robotLayer*` (assets, config, CSS, e2e selectors that use them).
- Run formatting/lint fixes as a **separate** commit.

Outcome: observation 7, 8, 10 resolved. Zero logic risk.

### Phase 2: split `gameState.ts`

- Move types to `types.ts`, register helpers to `registers.ts`, hand lifecycle to `hand.ts`, selectors to `selectors.ts`. The reducer in `gameReducer.ts` keeps the same exported name and event types.
- Split `gameState.test.ts` along the same lines. The existing test file is the characterization test: it must pass unchanged until the split, then be redistributed.

Outcome: observation 1.

### Phase 3: playback as its own module

- Introduce `PlaybackStep`, a discriminated union with a `type` field, produced from the wire events at the edge (`enqueue`). All `'kind' in action` checks become `switch (step.type)`.
- Split into `playbackReducer.ts` (pure), `timings.ts` and `usePlaybackTimer.ts`.
- Move `useRobotPlayback` into the board harness (it is the only user), or delete it if the harness can use the reducer directly.

Outcome: observations 4 and 5. Adding a new environment step (lasers) then means adding one union member and one `case`.

### Phase 4: connection hooks

- `request.ts`: one promise helper for "emit with ack, timeout, drop if the generation changed". Replace the hand-rolled variants in both hooks.
- `useEventState.ts`: one hook that owns `state`, the `current` ref and `dispatch`; use it for both reducers.
- `gameEvents.ts`: a table of `{ socketEvent, toEvent }`. One effect subscribes and unsubscribes from it. This removes the 24 lines of paired `on`/`off`.
- Extract `useProgrammingClock` and `useRegisterSync`. They observe state changes instead of being invoked from `dispatch`; if this changes timing, keep the `current`-ref write order and verify with `programming-timer.e2e.ts` and `player-registers.e2e.ts`.
- Make the pure parts testable: for example `estimateLocalDeadline(sentAt, receivedAt, serverTime, deadline)` and `registerCardIds(registers)` get plain unit tests.

Outcome: observations 2, 3 and 11. This is the highest-risk phase; do it last among the logic phases and only with the e2e suites green.

### Phase 5: view models

- `useActiveGameView(game)` (or plain selectors) returns exactly what `ActiveGame` renders: me, opponents, standings, `canProgram`, overlays. Panels receive narrow props, not the hook result.
- Move the `DisconnectOverlay` out of `ActiveGame.tsx`.
- Move the error-text map and `USER_ALREADY_IN_GAME_MESSAGE` to `app/errors.ts`; build `RobotPicker` props in the lobby component rather than in `App.tsx`.

Outcome: observation 6.

### Phase 6: board interaction and showcase

- Create `boardDataAttributes.ts` with the `data-board-*` names as constants used by `BoardViewport`, `useBoardInteraction` and the e2e helpers.
- Split `useBoardInteraction.ts` into the frame loop, camera/pointer handlers and the runtime-part collection. Keep the math in `boardMath.ts`. Do this only after the e2e board suite (`board.e2e.ts`, `pit.e2e.ts`) is green and consider it optional if the earlier phases already made the project demonstrable.
- Turn `tests/board-harness` into a dev-only showcase entry (for example `showcase.html` served by Vite in dev) that renders the board with `DEMO_BOARD`, plays queued actions, and shows HUD panels with canned states. This gives you something to demo with no server and no login.

Outcome: observations 9 and 12.

### Phase 7: documentation

- Keep [client.md](client.md) current (file paths change in Phase 1; sections 2 and 11 need updating).
- Update `figures/component-client.puml` to use the real module names and add the playback queue.
- Add `apps/client/README.md` with commands and a link to `client.md`; link from the root `README.md` structure section.

## Walkthrough order for demos

With the target structure the demo follows the folder order:

1. `app/App.tsx`: how a screen is chosen.
2. `connection/` and `membership/`: lobby flow, one event table.
3. `game/connection/gameEvents.ts`: every server event the game cares about.
4. `game/state/` and `game/playback/`: what each event does, then the playback queue.
5. `board/`: model to scene to view; the recipe table is easy to show.
6. The showcase page: change a recipe or add a robot and see it update.

## Risks and mitigations

- **Merge conflicts with in-flight branches.** There are many open `feat/*` and `ui/*` branches. Do Phase 1 quickly, announce it, and keep it free of edits so others can rebase mechanically (`git log --follow` and rename detection keep history).
- **Timing regressions in playback and the clock.** Covered by `programming-timer.e2e.ts`, `pit.e2e.ts`, `gears.e2e.ts`, `environment.e2e.ts` and the real-service suites. Run them, not just unit tests.
- **Hidden contracts.** CSS custom properties (`--tank-colour`, `--board-piece-*`) and `data-board-*` attributes are shared between components, CSS, interaction code and tests. Grep for each before renaming.
- **Scope creep.** Do not change the DOM/SVG rendering approach, the protocol, or the state-management library as part of this. None of these is needed to reach the goal.

## Suggested first week

1. Read [client.md](client.md) while stepping through `App.tsx` to `BoardViewport.tsx` in a running game.
2. Run all test suites; note any that are flaky or not run in CI.
3. Open the Phase 0 discussion with the team.
4. Do Phase 1 as three PRs: moves, `BoardViewport` and CSS splits, rename plus formatting.
