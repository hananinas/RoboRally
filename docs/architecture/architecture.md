# Architecture

This section describes RoboRally's software architecture: first the overall system, then the internal structure of `game-service`, then the `client`.

## System Architecture

The following diagram shows the four containers we are building, together with the two external identity systems the system depends on.

![Container diagram of the RoboRally system](figures/system.svg)

Source: [system.puml](figures/system.puml)

The `client` is a React single-page application that runs in the player's browser. It renders the game board and user interface, and communicates with the backend over Socket.IO for real-time game actions and state updates.

The `game-service` is the system's backend. It owns two responsibilities: it runs the actual game logic (lobbies, turns, robot movement), and it acts as the OIDC relying party for the client, following the Backend-for-Frontend (BFF) pattern. Authentication is handled server-side so that access tokens never reach the browser. The client only ever holds a session cookie.

Authentication and game logic are independent domains and could be split into separate services. We chose to keep them combined, following KISS and YAGNI: the added operational complexity of a second service isn't justified until an actual need for it — independent scaling, independent deployment — actually arises.

`kratos-hydra-ui` hosts the login and registration screens the player is redirected to during authentication. It is currently vendored from Ory's reference implementation and is expected to be replaced with a customized application over time to fit the project's visual design.

`robo-rally-db` is a SQLite database that persists game and player state, so that progress survives a service restart.

`Kratos` and `Hydra` are external, self-hosted systems from the Ory ecosystem. Kratos manages user identities and credentials. Hydra is the OAuth2/OIDC provider that issues and validates tokens. Neither is built or maintained by us.

At a high level, the player authenticates through `kratos-hydra-ui`, which is driven by Hydra and backed by Kratos. Once authenticated, the client communicates exclusively with `game-service`, which validates and exchanges tokens with Hydra directly and persists game state to `robo-rally-db`.

## Component View: `game-service`

The following diagram shows `game-service` split into its authentication components and its game-management components. These two parts share one component, the Session Store. Auth HTTP Routes create a session on login and destroy it on logout, while the Game Socket Server reads from the Session Store to authenticate every incoming Socket.IO connection.

![Component diagram of game-service](figures/component-combined.svg)

Source: [component-combined.puml](figures/component-combined.puml)

### Authentication

The **Auth HTTP Routes** component exposes the service's three authentication endpoints: login, callback, and logout. It delegates the actual OIDC protocol work to the **OIDC Client**, which builds authorization and end-session URLs and exchanges authorization codes for tokens with Hydra.

On a successful login, a session is created in the **Session Store**. The Session Store owns the session's validity logic: generating session IDs, checking expiry, and silently renewing a session via the **OIDC Client** shortly before it expires.

### Game Management

Socket.IO connections are accepted by the **Game Socket Server**, which authenticates each connection against the Session Store and dispatches incoming events to one of two handler groups, matching the pre-game and in-game phases of a session. The Game Socket Server also re-validates the session on every subsequent command and before every broadcast, disconnecting the socket immediately if the session has since expired.

**Lobby Handlers** implement listing, creating, joining, leaving, and starting a lobby. Lobby membership, and which lobby or game each user currently belongs to, is tracked by the **Membership Registry**, an in-memory-only component. Lobbies are not persisted in this version, since a waiting room carries no value worth protecting across a restart. Most other games also don't support lobby persistence so this is what a user would likely expect.

**Game Handlers** implement the actions available once a game has started: reattaching after a reconnect, leaving, and submitting a program. A started lobby is converted into a **Game Session**, which holds the live state of one running game (e.g. connected players and Socket.IO rooms). Game state is persisted through the **Game Repository** to `robo-rally-db` so players can reload a game. Game Handlers resolve which game a user currently belongs to via the **Membership Registry**, falling back to the Game Repository when a game isn't currently held in memory (e.g. after a restart).

Turn resolution is delegated to the **Action Scheduler**, which resolves programmed robot actions against the **Domain Model**. The Domain Model is the RoboRally rules engine, comprising the board, robots, players, and cards. The **Game Presenter** reads from the Domain Model and serializes game state into the wire-format payloads sent back to clients.

## Persistence

V3 Plan:

`game-service` persists what's expensive to lose and leaves everything else in memory.

### Persisted

Game state is split across three tables in `robo-rally-db`, all owned by the **Game Repository**:

- **`games`** — one row per game: id, status (`in_progress` / `finished` / `aborted`) - possible players as well
- **`game_snapshots`** — one row per completed round per game, holding the full state: board positions, each player's hand, deck, and checkpoint progress.
- **user** - we probably want to save additional user information other than username and id. Tbd what kind of information 

Writes to game_snapshots happen at the beginning of the game and after a finished round. Active games stay in memory, while inactive games get removed (when is tbd). Reloading to a game with rebuilds one from its latest `game_snapshots` row through the same construction path used for a new game.

### Not persisted

**Membership** — which lobby or game a user is currently attached to, along with the set of open lobbies, is tracked only by the in-memory **Membership Registry**.

**Sessions** — tracked only by the in-memory **Session Store**. Session have to be validated on every request and event emission. Storing them in a database would make this operation significantly more expensive. 

## Component View: `client`

The client is a thin view of the `game-service`. A note on terms: in this section *session* is the client's own in-memory `Session`, a snapshot of where the player stands. It is not the login session that `game-service` keeps in its Session Store and identifies with the cookie.

The client follows a state machine pattern. It has two state machines, one for membership (browsing, in a lobby, in an assembly, in a game) and one for the game itself. Together with the connection status they make up one immutable `Session` value. Every change, whether it comes from the server, the connection or the player, is an event that a pure reducer turns into the next state, and the screen shown is a function of that state. Imports run in one direction only, and the linter enforces it.

![Component diagram of the client](figures/component-client.svg)

Source: [component-client.puml](figures/component-client.puml)

- **`transport/`** speaks to `game-service`. It carries commands over Socket.IO, reads reference data and saved games over HTTP, and wraps each incoming message as a `ServerEvent`.

- **`wiring/`** is the composition root (together with `App.tsx` in the root folder). It creates the socket, store, commands and actions, hands the store and actions to the screens, and forwards server events and connection changes into the store. Once everything is set up, the other areas talk to each other directly. When the service rejects the socket as unauthenticated, it sends the browser to log in at `game-service`, which hands over to `kratos-hydra-ui`.

- **`application/`** is the session. It holds one immutable `Session`: the membership and game states from `domain/`, plus the connection status, whether a command is in flight and an `epoch` that counts lost connections. `sessionReducer` routes each event to the reducers from `domain/` and handles the connection fields itself. A store holds the current `Session` and notifies its subscribers after each change. It also holds the actions a player can take: each sends one command at a time, turns the acknowledgement into events, and falls back on a timeout policy when none arrives.

- **`domain/`** holds the rules of what the client knows. It defines the membership state machine (browsing, lobby, assembly, game), the game state machine (phase, hand, registers with undo and redo, timer, votes, the board and robot playback) and the events that move them. It defines state reducers: given a state and an event it returns the next state.

- **`ui/`** is React. It shows the screen that matches the session (the lobby, the board, the hand and registers, and the other players, reading the reference data for these through the `Api` interface). It keeps only presentation state such as drag, zoom and highlight, and calls actions to `application/` on clicks and key presses. 

Events come in two groups. Server events arrive through `transport/` with `wiring/` forwarding them to the store. Local events record what happened on the client: what the player or an action did, such as a register edit or the result of a command, and also a lost connection or a command in flight.

Some terms that sound alike mean different things:

- **Command and action.** A command is one request to the server over the socket, answered by an acknowledgement (`Commands`). An action is something the player can do, such as joining a lobby or submitting a program. It sends commands, if it needs any, and turns the replies into events. Some changes start as events instead: `ui/` sends each register edit straight to the store, and an action then saves the registers with a command.
- **`Api`.** Reads over HTTP outside the socket, such as maps, colours and saved games. The results are shown by `ui/` but never enter the session.
