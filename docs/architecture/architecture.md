# Architecture

This section describes RoboRally's software architecture: first the overall system, then the internal structure of `game-service`.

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

The client is a thin view of the `game-service`. It follows a state machine pattern: everything the client knows is one immutable session value, and every change, whether it comes from the server, the socket or the player, is an event that a pure reducer turns into the next state. Membership (browsing, in a lobby, in an assembly, in a game) is an explicit set of states, and the screen shown is a function of the current state.

![Component diagram of the client](figures/component-client.svg)

Events come in three groups. Server events arrive through `transport/` with `wiring/` forwardning them to the store. Local events record what the player or an action did, such as a register edit or the result of a command. A few session events track the connection and the command in flight.

- **`transport/`** speaks to `game-service`. It carries commands over Socket.IO, reads reference data and saved games over HTTP, and wraps each incoming message as a `ServerEvent`.

- **`wiring/`** is the composition root (together with `App.tsx` in root folder). It creates the socket, store, commands and actions, forwards server events and connection changes into the store, and gives the screens the session and actions.

- **`application/`** is the session. It holds one immutable `Session`: the membership state, the game state, whether the socket is connected, whether a command is in flight, and an `epoch` that increases each time the connection drops. The session store holds it. `sessionReducer` hands server and local events to the membership and game reducers from `domain/`, and handles the session's own events (connected, command started and finished) itself. If nothing changes, the store stays silent. Otherwise it replaces the session and tells subscribers. <br>
It also holds the actions a player can take. An action marks the session busy, sends one command, waits for the acknowledgement and turns the answer into local events. Only one command is in flight at a time. If the connection drops meanwhile, the answer is stale and dropped. If no answer arrives, a timeout policy either asks the service where the player is, reports a timeout, or does both.

- **`domain/`** holds the rules of what the client knows. It defines the membership state machine (browsing, lobby, assembly, game), the game state machine (phase, hand, registers with undo and redo, timer, votes, the board and robot playback) and the events that move them. It defines state reducers: given a state and an event it returns the next state.

- **`ui/`** is React. It shows the screen that matches the session (the lobby, the board, the hand and registers, and the other players, reading the reference data for these through the Api interface). It keeps only presentation state such as drag, zoom and highlight, and calls actions to `application/` on clicks and key presses. 


Source: [component-client.puml](figures/component-client.puml)
