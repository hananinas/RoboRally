# Communication

This document describes the v3.0.0 communication flow. [AsyncAPI](asyncapi.yaml) defines the exact payloads and rejection codes for the Socket.IO channel, with a [rendered reference](asyncapi.html); [OpenAPI](openapi.yaml) defines the HTTP endpoints.

## The pieces

Five applications talk to each other.

**The client** is the browser application. It renders the board, collects the player's card choices, and replays what the service reports. It is a presentation layer: it holds no authority over outcomes, and its state is always a projection of the service's.

**The Game Service** is authoritative. It owns the game state, applies the rules, resolves every action, and tells clients what changed. It is also the OAuth 2.0 client and Backend-for-Frontend (BFF) for authentication, which is why no token ever reaches the browser.

**The login app** presents the sign-in screen and verifies credentials against Kratos. It is deliberately a separate application, so credentials are never entered in the app that plays the game.

**Hydra** is the OAuth 2.0 authorization server and OpenID Provider. It runs the Authorization Code flow and issues the access, ID and refresh tokens.

**Kratos** owns identities and credentials. Hydra delegates the actual login to it, then takes the authenticated identity back.

The browser does visit Hydra and the login app during login, by being redirected to them. What it never receives is a token — those stay on the server. See [Authentication](#authentication).

## Definitions

A **user** is an authenticated identity, owned by Kratos and identified by `userId`.

A **session** is the Game Service's server-side record that a user is logged in. It is backed by the session cookie and has a bounded lifetime.

A **connection** is one Socket.IO socket.

A **lobby** is a group of users waiting to start a game on a chosen map, with one of them as its owner.

A **player** is one participant in a game as the rules see it, identified by `playerId`: a robot, a deck of cards, and checkpoint progress. It knows nothing about accounts.

A **seat** binds a user to a player. It is what survives a lost connection, and it ends only when that user leaves the game or is removed from it. A user holds at most one seat per game, and may hold seats in several unfinished games at once.

An **assembly** is the waiting room of a reopened saved game, the counterpart of a lobby for a game that already has seats. Its seat-holders gather there, each shown with a `presence` (`CONNECTED`, `RECONNECTING` or `ABSENT`), until the user who reopened the game starts it again. It closes when no seat is `CONNECTED` or `RECONNECTING`. See [Assembling](#assembling).

A **robot** is a player's piece on the board, identified by `robotId`. The design it is drawn as is a `robotDesignId`, chosen from the catalogue.

## Two channels

Client and service talk over two channels.

**Socket.IO** carries everything tied to a live connection: the authoritative game state and every change to it. These messages are ordered, replayable after a dropped connection, and addressed to a [room](#rooms-who-hears-what) rather than to a URL.

**HTTP** carries what outlives a connection.

The deciding property is caching. A Socket.IO payload cannot be cached by the browser, so it is re-sent on every reconnect. An HTTP response is cached and revalidated with an `ETag`, sending an empty `304` when nothing has changed. 

The HTTP surface is small — `/api/auth/*` for the login flow, `GET /api/maps` and `GET /api/maps/{mapId}/icon` for the maps, `GET /api/colors` for the player colours, `GET /api/robot-designs` for the robot designs, and `GET /api/games/resumable`, `GET /api/games/past` and `GET /api/games/past/{gameId}` for a user's own games — and is defined by [OpenAPI](openapi.yaml).

The reference routes are anonymous. The `/api/games` routes are the only ones that need a session, and their responses are marked `private` so no shared cache can hold one user's games.

## Two kinds of message

Over the Socket.IO channel, the client and the Game Service communicate with a bidirectional, event-based protocol that stays open for the life of the connection. Socket.IO negotiates its own transport underneath defaulting to HTTP long-polling, upgrading to WebSocket where available.

Two message patterns travel over it. They differ in who is addressed and whether a reply is expected.

A **command** is a request from client to service, following request/response. The client supplies an acknowledgement callback, which the service invokes with the outcome. Only the sender sees it. The outcome is either a success such as `LOBBY_JOINED`, or a rejection such as `NOT_A_MEMBER`.

An **event** is a server-initiated broadcast. It is addressed to a [room](#rooms-who-hears-what), carries no acknowledgement, and fires whenever the service has something to report. `robot.actionResolved` once a robot has moved is one example.

The names follow the same split. Commands read as instructions: `lobby.join`, `program.submit`, `game.leave`. Events read as things already finished: `lobby.updated`, `program.submitted`, `game.won`.

Socket.IO delivers events to a connection in the order the service emitted them. A connection might be dropped. For this scenario the service enables connection state recovery, so a reconnecting socket has its rooms restored and the events it missed replayed in order. Only when recovery fails does the client have a gap it cannot close from events alone, and it then resynchronizes from a snapshot instead — see [Reconnecting](#reconnecting).

## Rooms: who hears what

A **room** is a named set of connections, kept on the server. When the service needs several connections to receive the same event, it emits to the room rather than addressing each socket itself. Rooms are also how the service enforces privacy: a card that has not been played yet is only ever emitted to a room no other connection occupies.

There are four kinds.

### The user room

`user:{userId}` holds every connection that user has open. It carries news about games they hold a seat in but are not attached to: `game.assemblyUpdated` whenever an assembly for one of them opens or a seat's presence changes, and `game.assemblyClosed` once that assembly is gone.

### The lobby room

`lobby:{lobbyId}` holds the connection of every member of that lobby. It carries lobby-wide news, mainly `lobby.updated`, which fires whenever the membership, the owner, or a member's robot choice changes.

### The public game room

`game:{gameId}:public` holds the connections of that game's players. It carries what every player is entitled to see: resolved robot actions, checkpoint progress, who has connected or disconnected and whether the game is paused, and the fact that another player has submitted their program for the round — not what they submitted.

### The private player room

`game:{gameId}:player:{playerId}` holds one connection: the one currently attached to that player. It carries everything that must stay private, above all the player's hand of cards.

### How connections are added

Rooms exist only on the server, and a socket can sit in several at once: a player's connection is in both the public game room and its own private room. Clients cannot ask to join a room. Only the service can add connections and does so only after authorising the connection, confirming the user associated to that connection really is a member of that game, for instance.

## Errors and rejections

Most commands acknowledge failures with a specific outcome string rather than throwing. See [AsyncAPI](asyncapi.yaml), with a [rendered reference](asyncapi.html), for the exact payload shapes and the full set of rejection codes per command.

If an unexpected service failure makes gameplay unrecoverable, members receive `game.aborted {gameId}` through the [public room](#the-public-game-room) and the game ends permanently — see [Aborting](#aborting).

## Authentication

The Game Service is a **Backend-for-Frontend**: it runs the OpenID Connect flow and keeps the resulting tokens server side. The browser never receives an access token, an ID token, or a password. All it gets is a session cookie — `Secure`, `HttpOnly`, `SameSite=Lax` — which names a server-side session and which page scripts cannot read. An attacker who injects script into the page still cannot steal a token, because there is no token in the page to steal.

### Logging in

The client discovers it is unauthenticated by trying to connect: an unauthenticated Socket.IO handshake is rejected with `UNAUTHENTICATED`, and the client responds by navigating the browser to `/api/auth/login`.

`GET /api/auth/login` starts the Authorization Code flow with PKCE. The service generates a code verifier and a random `state`, stores both in transaction cookies scoped to `/api/auth/callback` and valid for five minutes, then redirects to Hydra with the code challenge.

Hydra redirects to the login app, a separate application that collects the credentials and verifies them against Kratos. Credentials are only ever entered there, never in the game client.

Hydra redirects the browser to `/api/auth/callback` with an authorization code. The service matches the `state` and verifier from the transaction cookies, exchanges the code for tokens, and reads `sub` and `preferred_username` from the ID token claims. It creates a server-side session holding the ID and refresh tokens, clears the transaction cookies, sets the session cookie, and redirects back to the game client.

![BFF token boundary](figures/bff-token-boundary.svg)

Source: [figures/bff-token-boundary.mmd](figures/bff-token-boundary.mmd)

### Connecting

The browser attaches the session cookie to the Socket.IO handshake. The service validates the session before accepting the connection and associates the authenticated user with the socket, which carries `userId` and `username` from then on. Connections without a valid session are rejected.

### Staying authenticated

A connection is not trusted on the handshake alone. The service re-validates the session on every command, and again on every broadcast. A socket whose session has expired is excluded from the emit before it is sent and is disconnected.

To keep the session from expiring mid-game, the service renews sessions in the background. Activity starts a refresh, which trades the refresh token for a fresh ID and refresh token and extends the session's lifetime. An idle session is never refreshed and simply expires.

![Session renewal sequence](figures/session-renewal.svg)

Source: [figures/session-renewal.mmd](figures/session-renewal.mmd)

### Logging out

`GET /api/auth/logout` destroys the server-side session and clears the session cookie. If a session was live, the service redirects to Hydra's end-session endpoint so the identity provider session ends too, and the browser is returned to the login screen.

![Logout sequence](figures/auth-logout.svg)

Source: [figures/auth-logout.mmd](figures/auth-logout.mmd)

## Membership

A **membership** is a user's place in one lobby or one game. The service keeps at most one per user, so nobody is playing two games, sitting in two lobbies, or in a lobby and a game at once. A seat is not a membership: a user may hold seats in several unfinished games while being a member of none of them.

A membership has a kind, `lobby` or `game`. When a lobby starts, every member's membership is promoted from the first to the second: the membership survives, only its kind changes.

A membership is held by at most one connection at a time, and that connection can be replaced without the membership ending. This is the whole basis of reconnection — the connection is disposable, the membership is not. A second connection trying to claim a membership that is already held is rejected rather than taking it over: a recovering socket is refused with `USER_ALREADY_IN_GAME`, and an explicit `membership.get` is answered `ALREADY_HAS_MEMBERSHIP`.

`membership.get {}` is the command for discovering or reclaiming a membership. It answers with whichever of three situations applies:

| Outcome | Meaning |
|---|---|
| `NO_MEMBERSHIP {user}` | the user belongs to nothing, so the client shows the lobby browser and their own games |
| `IN_LOBBY {lobby, user}` | the user is in a lobby |
| `IN_GAME {initialization, user}` | the user is in a game, and this is everything needed to rebuild it |
| `IN_ASSEMBLY {assembly, user}` | the user is in a game that has been reopened but not restarted |

A client sends it after logging in, and again whenever it has lost track of the authoritative state — see [Reconnecting](#reconnecting).

## Lobby

A client that received `NO_MEMBERSHIP` shows the lobby browser.

### Browsing

`lobby.list {}` answers with `LOBBIES_FOUND {lobbies}`.

Each entry in `lobbies` is a summary rather than a full lobby: `{lobbyId, name, mapId, playerCount, maxPlayers}`.

The maps, the colours and the robots are served via [HTTP](#two-channels):

- `GET /api/maps` lists every map, retired ones included, and `GET /api/maps/{mapId}/icon` serves one map's picker icon. A lobby may only be created on a map whose `retired` is false.
- `GET /api/colors` lists the colours a member may choose from, each `{hex, name}`.
- `GET /api/robot-designs` lists the robot designs a member may choose from, each with its name and the artwork it is drawn from.

### Creating or joining a lobby

`lobby.create {name, mapId}` makes a new lobby on the chosen map and seats the creator in it as owner.

`lobby.join {lobbyId}` joins an existing one. An unknown lobby leads to `LOBBY_NOT_FOUND`. A lobby at capacity to `LOBBY_FULL`.

Both request respond to `LOBBY_JOINED {lobby}` with lobby details, after which the client shows the waiting screen.

![Creating and joining a lobby](figures/lobby-join.svg)

Source: [figures/lobby-join.mmd](figures/lobby-join.mmd)

### Picking a robot

A member chooses a robot design and a colour with:

`lobby.selectRobot {robotDesignId, colorHex}`

New members start on a default robot and the first free colour in the palette.

Colours are exclusive within a lobby. The lobby object contains which ones are already taken. When two clients pick the same color at the same time, one of them gets `COLOUR_TAKEN {lobby}`.

On success the selector receives `ROBOT_SELECTED {lobby}` and every *other* member of the [lobby room](#the-lobby-room) receives `lobby.updated {lobby}`.

![Robot selection](figures/robot-selection.svg)

Source: [figures/robot-selection.mmd](figures/robot-selection.mmd)

### Leaving

The owner is the earliest-joined member still present. When the owner leaves, the next-earliest member becomes owner.

`lobby.leave {}` gives up the seat and answers `LEFT`. The service removes the connection from the [lobby room](#the-lobby-room) before releasing the seat, so the departing member is not sent the snapshot announcing its own departure. A lobby whose last member leaves is deleted.

![Leaving a lobby](figures/lobby-leaving.svg)

Source: [figures/lobby-leaving.mmd](figures/lobby-leaving.mmd)

Losing a connection is not the same as leaving. The seat is held for a ten-second grace period: the roster shows that member as `connected: false` and everyone receives an updated lobby, but the seat is released — and the membership dropped — only if the grace period elapses without a reconnect.

![Losing a connection in a lobby](figures/lobby-disconnect.svg)

Source: [figures/lobby-disconnect.mmd](figures/lobby-disconnect.mmd)

### Starting the game

Only the owner may start.

Every member must be connected. If any seat is unbound the start is refused with `LOBBY_MEMBER_DISCONNECTED` and the lobby is left untouched, so the owner can try again once the member is back or the grace period has dropped them.

Otherwise the service creates the game, seats the members, moves each connection out of the [lobby room](#the-lobby-room) and into the game's [public room](#the-public-game-room) and its own [private room](#the-private-player-room), and deletes the lobby. Each player then receives `game.started {initialization}` through their own private room, and the owner's command answers `STARTED {gameId}`.

[Initialization](#initialization) describes what that snapshot contains.

![Starting the game](figures/lobby-start.svg)

Source: [figures/lobby-start.mmd](figures/lobby-start.mmd)

## Playing a game
### Game lifecycle
A game is always in one lifecycle state: `active`, `paused`, `abandoned`, `aborted`, or `finished`. A game starts `active`, whether it was created from a lobby or restarted from storage. An [assembly](#assembling) is not a lifecycle state: a reopened game holds no state of its own until it is started. While the game is `active` it can be in one of these phases: `programming`, `activation`, or `upgrade`. A phase only exists while the game is active. Pausing does not clear the current phase, it is remembered and restored once the game resumes.

The diagram below shows every state and every transition between them:

![Game lifecycle](figures/game-lifecycle-statemachine.svg)

Source: [figures/game-lifecycle-statemachine.puml](figures/game-lifecycle-statemachine.puml)

- **`programming` → `activation`**, once every player has submitted their program. See [Programming](#programming).
- **`activation` → `upgrade`**, once all five registers have resolved and no robot has won. See [Upgrade phase](#upgrade-phase).
- **`upgrade` → `programming`**, once every player has finished the upgrade phase. See [Dealing the next hand](#dealing-the-next-hand).
- **`active` → `finished`**, when a robot completes the final checkpoint. See [Winning](#winning).
- **`active` → `paused`**, when a player disconnects. See [Pausing on disconnection](#pausing-on-disconnection).
- **`paused` → `active`**, once all remaining players are connected. This can happen when the last disconnected player reconnects or when a vote removes them from the game. See [Reconnecting](#reconnecting).
- **`active` or `paused` → `abandoned`**, once the last player has left. See [Abandoning](#abandoning).
- **`active` or `paused` → `aborted`**, on an unrecoverable service failure. See [Aborting](#aborting).

`abandoned`, `aborted` and `finished` are final: once a game reaches one of them, it does not change state again.

### Initialization
The service creates a fresh game, moves every member into its [public](#the-public-game-room) and [private](#the-private-player-room) player rooms, and removes the [lobby room](#the-lobby-room) and record. The service sends each player the following through their own [private room](#the-private-player-room):

`game.started {initialization: {outcome: JOINED, assignment, state, hand, program, programSubmitted}}`

`assignment` tells the client which `playerId` and `robotId` are its own, `hand` holds its cards, and `program` starts as five empty register slots with `programSubmitted` false.

`state` is the public game state every player shares, including `board` with the map's tiles and `robots` with each robot's position and facing.

Each robot carries the `robotDesignId` and `colour` chosen by its player in the lobby.

The board's start tiles decide where robots begin. Robots are placed in roster order, each taking the first free tile, so the earliest-joined member starts on the first one. Every robot starts facing north.

### Programming

Each player draws nine cards from a private deck, or ten with Memory Stick. The player assigns five cards to the registers in order and discards the rest when submitting the program.

The first hand arrives in `game.started` as `initialization.hand`. Later rounds deal through `cards.dealt` — see [Dealing the next hand](#dealing-the-next-hand).

#### Submitting

While choosing, the client saves its current selection:

`game.updateRegisters {cardIds}`

Five entries in register order, each a card ID from the player's hand or `null` for a slot not yet filled. The service acknowledges with `ACCEPTED`. Saving is what lets the service keep the cards already placed if the round ends on the deadline.

To lock the program in, the client sends:

`program.submit {cardIds}`

All five entries must now be filled, distinct, and drawn from the player's hand. Anything else is `INVALID_PROGRAM`. The service acknowledges with `ACCEPTED` and sends the player their own five cards back privately through `program.finalized` with `reason: SUBMITTED`.

Submitting is final: the service discards the rest of that player's hand, and any further `program.submit` or `game.updateRegisters` from them is rejected with `ALREADY_SUBMITTED` for the rest of the round.

Once every player has submitted, the phase moves to [activation](#activation).

#### What other players see

Each player's registers appear in the public game state as five slots in register order:

| Slot | Meaning |
|---|---|
| `{status: EMPTY}` | nothing placed yet |
| `{status: HIDDEN}` | a card is placed, but not which one |
| `{status: REVEALED, instruction}` | the register has already been executed |

As a player edits their selection, the [public room](#the-public-game-room) receives `game.registersChanged {gameId, playerId, registers}`, so everyone can see how far along the others are without seeing which cards they chose. When a player locks their program in, the room receives `program.submitted {gameId, playerId}`.

A slot becomes `REVEALED` during activation, as `robot.actionResolved` reports the card that just ran, and stays that way until the next hand resets all five to `EMPTY`. A player's hand itself is never public.

![Programming](figures/programming.svg)

Source: [figures/programming.mmd](figures/programming.mmd)

### Programming timer

The first accepted `program.submit` starts a shared 30-second countdown. The upgrade phase reuses this timer, starting on the first accepted `upgrade.done`. Later submissions and purchases do not restart it. Whenever the timer changes, the [public room](#the-public-game-room) receives:

`program.timerChanged {gameId, serverTime, timer}`

| `timer` | Meaning |
|---|---|
| `{status: IDLE}` | nobody has finished the current phase yet |
| `{status: RUNNING, deadline}` | the current phase is open until `deadline` |
| `{status: CLOSED}` | the deadline has passed or programming has ended |

`serverTime` and `deadline` are Unix timestamps in milliseconds, and the public game state carries the same timer state as `programmingTimer`.

The timer event says when the deadline falls on the *server's* clock. A client cannot simply count down to that moment, because its own clock may be minutes out — browser clocks drift, and users change them.

Subtracting gives a duration instead: `deadline - serverTime` is how much time was left when the service sent the event. But the client does not know how long that event spent in transit, so it does not know how stale the figure is.

`clock.get {}` closes that gap. The client sends it and the service replies `CLOCK {serverTime}`, reading the clock immediately before replying. Because the client timed the round trip itself, it knows that timestamp was true about half a round trip ago — enough to turn the service's deadline into a countdown it can run on its own stopwatch.

No membership is required, and the service enforces the deadline regardless of what any client displays.

#### When the deadline passes

Players who have not submitted have their programs completed for them: the cards they placed are kept and the gaps filled from the rest of their hand. They receive `program.finalized {gameId, playerId, reason: TIMEOUT, cards}` privately. The timer then goes `CLOSED` and activation begins. A submission that arrives a moment late is rejected with `WRONG_PHASE`.

A disconnect pauses gameplay but does not extend the deadline. Programs are still finalized when it passes; activation waits until every remaining player is connected.

![Programming timer](figures/programming-timer.svg)

Source: [figures/programming-timer.mmd](figures/programming-timer.mmd)

### Activation

Once every player has a finalized program, the service resolves the five registers in order. Activation is a single ordered stream of steps: each one emits either a resolved robot action or a board effect, and clients apply them in the order they arrive.

Within a register, robots act one at a time in antenna priority — nearest to the antenna first. Priority is recomputed before every action, so pushing a robot changes who moves next.

Each resolved action is emitted to the [public room](#the-public-game-room) as `robot.actionResolved`. It reports which register ran, which robot acted, what its card did, where that robot and any robots it moved ended up, and any reboots the action caused.

![Activation](figures/activation.svg)

Source: [figures/activation.mmd](figures/activation.mmd)

#### Decisions

Some steps ask their owner a question before activation can continue. Sandbox Routine and Weasel Routine let the player choose what the card does, and a reboot lets them choose which way the robot faces when it lands. Either way the stream stops until the answer arrives.

The service emits `game.decisionsChanged` twice for the same moment: to the chooser's [private room](#the-private-player-room) carrying the question and its legal options, and to everyone else in the [public room](#the-public-game-room) excluding them. Both carry `decisionPlayerId`, so every client knows who is being waited on. A `null` means nothing is pending.

The chooser answers with:

`game.submitDecisions {groupId, answers}`

The service checks the answer against the group it is actually waiting on and the player who owes it, so a stale or repeated submission cannot advance activation a second time. Anything that does not match is `INVALID_DECISIONS`. Once accepted, the stream resumes.

![Decisions](figures/decisions.svg)

Source: [figures/decisions.mmd](figures/decisions.mmd)

#### Board effects

Once every robot in a register has acted, the board itself acts. The service runs a fixed sequence of steps, each working from the state the previous one left: conveyors move robots in three passes, blue twice, then green, then matching push panels move robots one space, then gears turn them, then board lasers fire (on boards that have them), then active robots fire, then energy tiles hand out their cubes, then checkpoints are scored.

Each step that changes anything is emitted to the [public room](#the-public-game-room) as `environment.stepResolved`, naming its `kind`:

| `kind` | Reports |
|---|---|
| `CONVEYORS` | the robots a belt moved, and where they ended up |
| `PUSH_PANELS` | the firing panel coordinates, zero-based register index, moved robots and reboots. Panels fire when their printed `activeRegisters` contain `registerIndex + 1` |
| `GEARS` | the robots a gear turned, which changes their facing without moving them |
| `LASERS` | each board laser's beam: where it ends and what it hits. Emitted on every board with lasers, even when no beam hits a robot. A hit awards one SPAM card per beam in the laser’s strength |
| `ROBOT_LASERS` | shots that hit a robot. Walls and the priority antenna block shots. Each hit awards one SPAM card through the damage-card flow |
| `ENERGY` | the players who took an energy cube, and the tile each took it from |
| `CHECKPOINTS` | the players who advanced a checkpoint |

A step with nothing to report emits no event, so clients see only what actually happened.

![Board effects](figures/board-effects.svg)

Source: [figures/board-effects.mmd](figures/board-effects.mmd)

#### Energy

Some tiles are energy tiles (`Tile.type` `ENERGY`). Each starts the game with one energy cube, shown by `energyCube: true`. Every player starts with the 5 energy the rulebook gives them. `PlayerState.energy` holds a player's current energy, so reconnecting players see it too.

The `ENERGY` step lists every robot that took a cube that register (2016 Game Guide, pages 8 and 13):

- A robot that ends a register on an energy tile that still holds its cube takes it (`source: TILE`). The tile stays empty for the rest of the game.
- A robot that ends the fifth register on an empty energy tile takes a cube from the energy bank (`source: BANK`). The bank never runs out.
- A robot takes at most one cube per register.

Each entry carries the player's new `energy` total. A Power Up card gives the acting player one energy; `robot.actionResolved` then carries the new total in `energy`. Players spend energy in the [upgrade shop](#upgrade-shop).

### Upgrade phase

The upgrade phase sits between a finished round and the next programming round. When a round's last register has resolved and no robot has won, the service broadcasts:

`upgrade.started {gameId}`

to the [public game room](#the-public-game-room). The round's programs are discarded and every player's registers are reset to five `EMPTY` slots, so no player holds a hand during this phase.

Each player finishes the phase by sending:

`upgrade.done {}`

The player comes from the authenticated connection. A successful request is acknowledged with `ACCEPTED`, and the service broadcasts:

`upgrade.playerDone {gameId, playerId}`

to the [public game room](#the-public-game-room). `PlayerState.upgradeDone` carries the same flag in snapshots, so a reconnecting client sees who is already done. A repeated request is answered with `ALREADY_DONE`, and a request outside the upgrade phase with `WRONG_PHASE`.

#### Upgrade shop

Each player can buy one item in priority order before pressing Done. The shop groups offers by type.

| Robot upgrade | Energy | Effect |
| --- | ---: | --- |
| Hover Unit | 1 | Cross pits during a programmed move. Stopping on a pit still reboots the robot. |
| Recharge | 0 | Use once to gain 3 energy. |
| Firewall | 3 | Take no SPAM damage on reboot. |
| Memory Stick | 3 | Draw one extra programming card each round. |
| Double Barrel Laser | 2 | Deal one extra SPAM with each robot laser hit. |

New decks start without routines. Buying a `ROUTINE` puts a programming card in the player's discard pile. It stays in the deck and is listed in `PlayerState.upgrades` without using an equipment slot. Sandbox costs 4 energy, Weasel costs 2, and Speed, Repeat and Energy cost 3 each. Energy Routine resolves as Power Up.

**Refilling the shop.** The shop opens with the phase and is refilled to one card per player. If the shop is already full, nobody bought last round, so its cards are discarded and a fresh set is dealt. The upgrade deck holds several copies of each card. Discarded and used cards go to an upgrade discard pile, which is shuffled back into the deck when it runs out, so the shop never stays empty. The shop closes again when the phase ends.

**Buying in priority order.** Players take turns by priority, using the same antenna rule as activation (p. 4). Alongside `upgrade.started`, and after every turn, the service broadcasts

`upgrade.shopChanged {gameId, shop: {cards, buyerId}}`

to the [public game room](#the-public-game-room). `buyerId` names the player whose turn it is, and is `null` once every player has taken their turn. On their turn a player buys one card:

`upgrade.buy {cardId}`

A successful purchase pays the card's `cost` from the player's energy, acknowledges `ACCEPTED`, and broadcasts

`upgrade.bought {gameId, playerId, card, energy}`

A purchase is rejected with `NOT_YOUR_TURN`, `CARD_NOT_IN_SHOP` or `NOT_ENOUGH_ENERGY`. It is also rejected with `UPGRADE_SLOTS_FULL` when the player already holds three permanent or three temporary upgrades of the requested kind. This is a house rule: the rulebook lets the player discard one to make room. Finally, it is rejected with `ALREADY_OWNED` for a permanent upgrade the player already has, and with `WRONG_PHASE` outside the upgrade phase, when the shop is closed.

When the 30 seconds expire, all remaining players pass automatically and keep their purchases. As in programming, a pause does not stop the countdown. New hands are dealt once the game resumes.

Passing is pressing Done: `upgrade.done` ends the player's turn in the shop as well, so the next player can buy without waiting for someone who has finished. Buying does not finish the phase; a player who bought still presses Done.

**Using a temporary upgrade.** During the programming or activation phase a player uses a temporary upgrade with

`upgrade.use {cardId}`

The effect resolves at once, the card is discarded, and the service broadcasts

`upgrade.used {gameId, playerId, card, energy}`

A robot that rebooted this round may not use upgrades (p. 15), so the request is rejected with `ROBOT_REBOOTED`.

`PlayerState.upgrades` lists each player's upgrades and `PublicGameState.upgradeShop` holds the open shop, so reconnecting players see both.

The client shows the upgrade screen with the shop and a Done button once the queued actions from the round have finished playing.

A player who leaves or is removed during the upgrade phase counts as done and leaves the buying order, so neither the phase nor the shop waits for a player who is no longer in the game.

### Dealing the next hand

Once every player has finished the upgrade phase, the service deals each player a private hand for the next programming round. This is the `upgrade` → `programming` transition.

Each player receives:

`cards.dealt {gameId, playerId, cards}`

through the player's [private room](#the-private-player-room).

Each hand goes out before the timer resets to `IDLE`, so no client is told the new round is open before it has cards to play. From there the round begins again at [Programming](#programming).

![Dealing the next hand](figures/next-hand.svg)

Source: [figures/next-hand.mmd](figures/next-hand.mmd)

### Winning

A player wins when their robot reaches the final checkpoint. This is the `active` → `finished` transition and it is final: the stream stops where it is, remaining registers go unresolved, and no new hand is dealt.

The service broadcasts to the [public room](#the-public-game-room):

`game.won {gameId, playerId, username}`

The event follows the checkpoint step that caused it. `winner` in the public state holds the same `{playerId, username}` and is `null` while the game runs, so a player who reconnects afterwards still learns the result. The username is recorded at the moment of winning, so it is still reported after the winner has left.

Gameplay commands are then rejected with `GAME_FINISHED`. Players leave with `game.leave`, and the game is removed when the last one goes.

### Aborting
If the service hits a failure it cannot recover from, the game moves straight to `aborted`, from either `active` or `paused`. This is a safety mechanism and not an expected part of play like winning or pausing. Like winning it is game ending and permanent.

The server broadcasts this to the [public room](#the-public-game-room) with `game.aborted {gameId}`. See [Errors and rejections](#errors-and-rejections) for the full payload.

### Abandoning
A game whose last player leaves moves to `abandoned`, from either `active` or `paused`. Nobody is left to tell, so no message is broadcast. It is game ending and permanent: the game appears under `GET /api/games/past` with `ending: ABANDONED` and cannot be reopened.

### Leaving a game

An explicit `game.leave {}` removes the owning connection's player and robot, frees the occupied tile, and revokes its [public](#the-public-game-room) and [private](#the-private-player-room) room access. It answers `LEFT`. Remaining members receive `game.playerLeft {gameId, playerId, robotId}` through the public room. A disconnected player remains a member: disconnecting is not leaving, and neither is [detaching](#backing-out).

### Interruptions

#### Pausing on disconnection

When the service detects that a player has disconnected, it pauses the game. This is the `active` → `paused` transition: no further action runs until play resumes, including one that was already scheduled when the disconnect was detected.

The service announces it to the [public room](#the-public-game-room):

`game.playerConnectionChanged {gameId, playerId, connected: false, paused: true}`

A pause does not stop the programming timer. If the game pauses while players are still programming, the deadline arrives as scheduled and every program is finalized — the round does not wait for the missing player.

What a pause does stop is activation: the next step only runs once every remaining player is connected. So a disconnected player cannot gain thinking time, but they can hold activation up indefinitely. The others can [vote to remove them](#voting-to-remove-a-disconnected-player).

A pause therefore ends one of two ways: the player comes back, or the others remove them.

![How a pause ends](figures/pause.svg)

Source: [figures/pause.mmd](figures/pause.mmd)

#### Voting to remove a disconnected player

While a game is paused, each disconnected player becomes the target of a `KICK_DISCONNECTED_PLAYER` proposal. Connected players vote with:

`game.vote {proposalId, inFavour}`

`inFavour: false` takes a vote back. Only votes in favour count towards a proposal, so holding no vote and voting against are the same thing, and there is no way to vote a proposal down — it passes or it stands open.

A kick needs two thirds of the connected players in favour, rounded up. A proposal closes when its target reconnects.

Each proposal is broadcast to the [public room](#the-public-game-room) as `game.votesChanged`, naming the players whose vote currently stands in `voters`. A client reads its own vote from that list rather than remembering what it sent, so a reconnection cannot leave it showing a vote the service has already dropped. When a kick passes, the service removes that player's membership and robot and sends `game.playerLeft`. Play resumes once every remaining player is connected.

#### Voting to adjourn

An `ADJOURN_GAME` proposal is offered for the whole game, and is voted on with the same `game.vote`. It needs every connected player in favour.

A stored game always stands as it was at the start of the current round, which `currentRound` in the public state names. Adjourning writes nothing: it releases the game, so everything after that round boundary is lost.

When it passes, the service broadcasts `game.adjourned {gameId}` to the [public room](#the-public-game-room), takes every member out of the game's rooms and drops the game from memory. No seat is given up and the stored game keeps `in_progress`, so it reappears in every seat-holder's [resumable list](#finding-a-game).

#### Reconnecting

After an unexpected connection loss, the client attempts to reconnect automatically through Socket.IO. If Socket.IO can reestablish the connection, it will try to replay missed events through its [connection state recovery mechanism](https://socket.io/docs/v4/connection-state-recovery).

There are two possible outcomes:

1. Connection state recovery succeeds and missed events are replayed.
2. Connection state recovery fails, so the client establishes a new authenticated Socket.IO connection and calls `membership.get` to obtain a fresh authoritative snapshot.

##### Successful connection state recovery
If recovery succeeds, Socket.IO replays the missed events. The client applies them in order on top of its retained local game state.

![Successful connection state recovery sequence](figures/reconnect-recovery-success.svg)

Source: [figures/reconnect-recovery-success.mmd](figures/reconnect-recovery-success.mmd)

##### Failed connection state recovery
If state recovery is unsuccessful, the client reinitializes by sending `membership.get {}`, the same command used for normal game initialization. If the user is still a game member, the service reattaches the connection to their existing player membership and returns the current authoritative state through `IN_GAME {initialization, user}`. The client replaces its local game state with this initialization before processing further game events.

![Failed connection state recovery sequence](figures/reconnect-recovery-failure.svg)

Source: [figures/reconnect-recovery-failure.mmd](figures/reconnect-recovery-failure.mmd)

## Resuming a game

If every member loses their connection and no one returns within five minutes, the service drops the game from memory.

The service saves a game whenever a round's programming phase opens, once that round's hands have been dealt. Nothing in between is saved.

The save includes each player's upgrades, the face-up shop cards, the draw and discard piles, and whether the next refill should replace unsold cards. A game saved before upgrades were introduced resumes with a fresh upgrade deck and no owned upgrades.

### Finding a game

Two [HTTP](#two-channels) requests list the signed-in user's own games:

- `GET /api/games/resumable` — unfinished games the user holds a seat in but is not a member of. Each row's `assembling` says whether another seat-holder has it open right now.
- `GET /api/games/past` — games they held a seat in that have finished or been aborted.

A game the user left, or was removed from, is in neither list while the others keep playing it, and in the past list once it ends.

### Assembling

`game.reopen {gameId}` loads a game back into memory and makes the sender a member of it, or a member of an assembly another member has already opened. It answers `ASSEMBLING {assembly}`, and every other member of the [public room](#the-public-game-room) receives `game.assemblyUpdated`. A client that reconnects into one is answered `IN_ASSEMBLY` by `membership.get`.

`game.assemblyUpdated` also reaches every seat-holder who is not in the assembly, through their [user room](#the-user-room). `game.assemblyClosed` follows there once the assembly is gone.

An assembly is lobby-shaped: the roster, each seat-holder's robot design, colour and checkpoint progress, how many rounds the game has completed, and each seat's presence.

Each seat reports a `presence`. `CONNECTED` means someone is holding it. When a connection drops the seat becomes `RECONNECTING` and is kept for a short while; if they return it is `CONNECTED` again, and if they do not it becomes `ABSENT`. An assembly with no seat `CONNECTED` or `RECONNECTING` has nobody left to wait for, so it closes and the game goes back to its seat-holders' resumable lists.

`game.reopen` can also answer:

| Outcome | Meaning |
|---|---|
| `NOT_A_MEMBER` | the user never held a seat in this game |
| `NO_LONGER_A_MEMBER` | the other members continued the game without this user, who was removed |
| `GAME_ENDED` | the game finished or was aborted, so it is in the past list |
| `ALREADY_HAS_MEMBERSHIP` | the user is already a member of another lobby or game |
| `BOARD_UNAVAILABLE` | the game's map can no longer be loaded |
| `GAME_NOT_FOUND` | unknown game |

### Continuing

The owner of an assembly is whoever reopened it, and only the owner may send `game.start {absentUserIds}`. The owner confirms the exact set of absent users whose seats and robots will be removed permanently. Omitting the list confirms nobody is absent. A mismatch or missing connection returns `ROSTER_CHANGED` without starting. Review attendance before retrying.

Because that removal is permanent, a start is refused with `MEMBER_RECONNECTING` while any seat is still being kept for someone on their way back. Once every seat is `CONNECTED` or `ABSENT` the owner decides, and starting leaves the absent ones behind.

The game moves to `active{programming}`, and each remaining player receives `game.started {initialization}` through their own [private room](#the-private-player-room) — the same event a lobby start sends.

### Backing out

`game.detach {}` releases the membership and keeps the seat, so the game returns to the sender's resumable list.
