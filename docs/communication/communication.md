# Communication
The Client and Game Service use Socket.IO to communicate with each other. 
Client requests receive acknowledgement callbacks. Game state changes and gameplay updates are delivered as events.

This document describes the v1.4.0 communication flow. [AsyncAPI](asyncapi.yaml) defines the exact payloads and rejection codes, with a [rendered reference](asyncapi.html).


## Rooms

Server side Socket.IO rooms scope event broadcasts to only the connections that should receive them. The service uses three kinds:

- `lobby:{lobbyId}` — every connection currently waiting in that lobby. Carries lobby-wide updates such as `lobby.updated`, sent whenever membership, ownership, or a member's robot selection changes.
- `game:{gameId}:public` — every connection currently a member of that game. Carries events every player needs to see: resolved robot actions, checkpoint progress, connection and pause state, and the fact that another player has submitted their program for the round.
- `game:{gameId}:player:{playerId}` — only the connection currently attached to that player. Carries anything that must stay private to that player (eg. their hand of cards).

Rooms are constructed server side. Clients never request to join a room directly — the server only calls `socket.join()` after validating a request, such as confirming a connection's game membership. This is what keeps the private player room private: there is no client-facing operation that could attach a socket to another player's room and expose private details such as their hand.

## Authentication
Authentication is handled using OpenID Connect (OIDC) with Hydra. The Game Service acts as the Backend for Frontend (BFF): instead of giving the browser an access token directly, it maintains the authenticated session itself. Passwords, Access and ID tokens never reach client-side JavaScript. The browser only ever holds a Secure, HttpOnly session cookie, which scripts cannot read even if an attacker manages to inject code into the page (XSS).

When the user is not authenticated, the browser starts login through the Game Service. The Game Service redirects the browser to Hydra, which redirects to Kratos for the user to authenticate, then completes the OIDC Authorization Code flow. After successful authentication, the Game Service creates a server-side session and returns a Secure, HttpOnly session cookie to the browser.

When the client establishes a Socket.IO connection, the browser includes the session cookie in the connection handshake. The Game Service validates the session before accepting the connection and associates the authenticated user with the socket. Unauthenticated Socket.IO connections are rejected.

An authenticated Socket.IO connection is not only checked at connect time. The Game Service re-validates the session on every command the client sends, and again before every broadcast to that socket, disconnecting it immediately if the session has since expired.

To avoid triggering that disconnect during normal play, the Game Service silently renews sessions using a refresh token obtained at login, refreshing the access token shortly before it expires. Renewal only happens when activity triggers a session check; an idle session is not refreshed and simply expires. Because a long-lived Socket.IO connection cannot receive a fresh `Set-Cookie`, the session cookie's lifetime tracks the refresh token's TTL rather than the access token's — by default 24 hours — which caps how long continued activity can keep a session alive before the user must log in again.

The following diagram documents session renewal:

![Session renewal sequence](figures/session-renewal.svg)

Source: [figures/session-renewal.mmd](figures/session-renewal.mmd)

The following diagram documents authentication:

![Authentication sequence](figures/auth-login.svg)

Source: [figures/auth-login.mmd](figures/auth-login.mmd)

### Logout

To log out, the client sends `GET /auth/logout` to the Game Service. The Game Service destroys the server-side session — discarding its refresh token, so the session cannot be silently renewed afterward — and clears the session cookie, then redirects the browser to Hydra's end-session endpoint to terminate the identity provider session as well. Hydra redirects back to the login screen once its session has been cleared.

![Logout sequence](figures/auth-logout.svg)

Source: [figures/auth-logout.mmd](figures/auth-logout.mmd)

## Lobby
After successful authentication, the client sends a `membership.get` request to determine if the user has an existing membership. 
If he does not, `membership.get` acknowledges with `NO_MEMBERSHIP {user}` and the client is shown the lobby screen.

If a listed player disconnects before Start, `LOBBY_MEMBER_DISCONNECTED` leaves the lobby intact; the owner can retry after membership updates.

### Listing lobbies
The client then requets a list of existant lobbies via

`lobby.list`

A successful request returns:

`LOBBIES_FOUND {lobbies, maps, robots}`

The server owns the map and robot catalogs. Each catalog entry contains its ID,
display name, icon, and whether it is the default for lobby creation. Clients use
the returned catalog metadata rather than defining available robot names or
icons locally. Lobby snapshots also include the robot catalog so it is available
when restoring an existing lobby.

From there the user has two options, creating a lobby or joining a lobby.

### Creating a lobby
The client sends `lobby.create`. As of this version there are no options and the server just assigns values for name and map. The creator becomes the lobbies owner. 

### Joining a lobby
Alternatively, the user can join an existing lobby. Once a lobby has been selected, the clients sends `lobby.join {lobbyId}`. 

### Selecting a robot
While waiting in a lobby, a client can select its player's robot with `lobby.selectRobot {robotSpriteId}`. The ID must be present in the server-provided robot catalog. New lobby members start with the entry marked `defaultForLobbyCreation`.

The selection is scoped to the authenticated lobby member. The server acknowledges a successful selection with `ROBOT_SELECTED {lobby}`. Other lobby members receive the updated full lobby snapshot through `lobby.updated {lobby}`; the selecting connection is not sent a duplicate event because it receives the snapshot in the acknowledgement. Unknown robot IDs are rejected with `INVALID_REQUEST`; a connection that is not a member of a lobby is rejected with `NOT_LOBBY_MEMBER`.

The robot catalog is authoritative. The server discovers the tank and fork-clamp designs from `tanks.hbls` and `fork-clamp.hbls` and returns one entry per robot asset in `lobby.list`, lobby joins, lobby snapshots, and `membership.get`. Each file's SVG symbols form the layers of one robot design. The client must render the server list and must not independently truncate or substitute it. If a selection acknowledgement times out, the client performs `membership.get` to refresh and reconcile the lobby snapshot.

The selected sprite is included in each player's lobby roster as `robotSpriteId`. When the lobby starts, the same sprite ID is copied to that player's game robot; the robot's server-assigned colour remains a separate property.

### Starting a game
Both `lobby.join` and `lobby.create` acknowledge with `LOBBY_JOINED {lobby}` after which the client enters the waiting screen. All non owner users, then wait for the owner to start the game via `lobby.start {}`. 

Once a game has successfully started , the onber receives `STARTED {gameId}` as the command acknowledgement. How the game is initialised is described in [Initialization](#initialization).

### Lobby Membership
`LOBBY_JOINED`, `IN_LOBBY`, and `lobby.updated` include the full `lobby.players` roster (`userId`, `username`, `robotSpriteId`) in join order and the robot catalog. Clients replace their roster on each snapshot; `lobby.list` returns lobby summaries, map metadata, and the robot catalog.

While waiting, `lobby.leave {}` or disconnecting removes membership. Leaving returns `LEFT`. Ownership passes to the earliest remaining member, announced to the [lobby room](#rooms) through `lobby.updated {lobby}`. An empty lobby is deleted. A disconnected lobby member returns to browsing after reconnecting.

The following diagram documents the lobby lifecycle:

![Lobby lifecycle sequence](figures/lobby-lifecycle.svg)

Source: [figures/lobby-lifecycle.mmd](figures/lobby-lifecycle.mmd)

## Game has started
### Game lifecycle
A game is always in one lifecycle state: `active`, `paused`, `aborted`, or `finished`. While the game is `active` it can be in one of these phases: `programming` or `activation`. A phase only exists while the game is active. Pausing does not clear the current phase, it is remembered and restored once the game resumes.

The diagram below shows every state and every transition between them:

![Game lifecycle](game-lifecycle-statemachine.svg)

- **`programming` → `activation`**, once every player has submitted their program. See [Programming](#programming).
- **`activation` → `programming`**, once all five registers have resolved and no robot has won. See [Dealing the next hand](#dealing-the-next-hand).
- **`active` → `finished`**, when a robot completes the final checkpoint. See [Winning](#winning).
- **`active` → `paused`**, when a player disconnects. See [Pausing on disconnection](#pausing-on-disconnection).
- **`paused` → `active`**, once all remaining players are connected. This can happen when the last disconnected player reconnects or when a vote removes them from the game. See [Restoring the connections](#restoring-the-connections).
- **`active` or `paused` → `aborted`**, on an unrecoverable service failure. See [Aborting](#aborting).

`aborted` and `finished` are final: once a game reaches either one, it does not change state again.

### Initialization
The service creates a fresh game, moves every member into its public and private player rooms, and removes the lobby room and record. The service sends each player the following through their own `game:{gameId}:player:{playerId}` room:

`game.started {lobbyId, initialization: {outcome: JOINED, assignment, state, hand, programSubmitted}}`

`state` includes `serverTime` and `programmingTimer`. The private `program` contains five register slots, each a card or `null`. Initialization restores the player's current selection or finalized program.

`state.proposals` contains the open proposals and their current tallies. The client uses an empty list when this field is absent.

Each robot in the public game state includes the `robotSpriteId` selected by its player in the lobby, alongside the server-assigned `colour`.

Each map has six starting tiles. When the game starts, the service places every robot on a random free starting tile.

### Programming
During the programming phase, each player submits five distinct card IDs in register order for the current round.

The client sends:

`program.submit {cardIds}`

A successful submission receives:

`ACCEPTED`

The server then emits:

`program.submitted {gameId, playerId}`

to the [public room](#rooms).

This announces that the player's program is finalized. The service also sends the five cards privately through `program.finalized`, with `reason: SUBMITTED`.

### Public registers

`PlayerState.registers` holds five slots in register order. `{status: EMPTY}` means no card is placed, `{status: HIDDEN}` means a card is placed without exposing its identity, and `{status: REVEALED, instruction}` shows an already-executed register. EMPTY and HIDDEN carry only their status. Each player's hand stays private.

While programming, the client sends `game.updateRegisters {cardIds}` with its current register selection. Each of the five entries is a card ID or `null` for an empty slot. Sending the selected IDs lets the service preserve assigned cards when time expires.

The service acknowledges the update and broadcasts `game.registersChanged {gameId, playerId, registers}` with HIDDEN and EMPTY slots. The private selection is also included in `game.started` and `membership.get`.

`NOT_A_MEMBER` rejects a connection without valid transport ownership of the game and player; `PLAYER_NOT_IN_GAME` reports that the resolved player is absent from the domain game's roster. `GAME_PAUSED`, `GAME_ABORTED` and `GAME_FINISHED` report the corresponding lifecycle state rather than `WRONG_PHASE`. Rejected lifecycle updates do not mutate registers or broadcast `game.registersChanged`.

The client reveals a slot from `robot.actionResolved`, which carries `playerId`, `registerIndex` and `instruction`. `game.started` and `membership.get` include every player's registers, revealed slots included, until the next hand resets them to five EMPTY slots.

### Programming timer

The first accepted `program.submit` starts a shared 30-second countdown. The service broadcasts:

`program.timerChanged {gameId, serverTime, timer}`

`serverTime` and `deadline` are Unix timestamps in milliseconds. `PublicGameState.programmingTimer` contains the same timer state.

An authenticated connection can send `clock.get {}` to obtain `CLOCK {serverTime}`
through its acknowledgement. The service reads the timestamp immediately before
sending the reply, allowing clients to measure a round trip and estimate the
server clock. No lobby or game membership is required. Invalid payloads receive
`INVALID_REQUEST`; the request does not change game state or broadcast events.

When a RUNNING timer arrives or a connection resumes, the client samples `clock.get`,
recording `sentAt` and `receivedAt` with `performance.now()`. In the reply callback,
it estimates `midpoint = sentAt + (receivedAt - sentAt) / 2` and anchors
`localDeadline = midpoint + (deadline - serverTime)` using the reply's timestamp.
The display counts down from `localDeadline - performance.now()`, independently of
timer-event delivery, rendering delays and the browser's wall clock. The midpoint
assumes similar travel times in both directions; the server enforces the deadline.
Old connection or timer replies are ignored. A failed sample keeps an existing
estimate; without one, the numeric countdown stays hidden until a sample succeeds.

| State | Payload | Meaning |
|---|---|---|
| Idle | `{status: IDLE}` | Waiting for the first submission. |
| Running | `{status: RUNNING, deadline}` | Programming is open until the deadline. |
| Closed | `{status: CLOSED}` | Programming has ended. |

When all players submit or the deadline expires, the service finalizes the programs. At expiry, it preserves accepted register selections and fills missing slots. Each affected player receives `program.finalized {gameId, playerId, reason: TIMEOUT, cards}` privately and replaces their selection with the returned five cards.

For both submission and timeout, the public room receives `game.registersChanged` with five HIDDEN slots and `program.submitted`. The service sends finalization events before the CLOSED timer event, followed by activation events. Further programming requests receive `WRONG_PHASE`.

On reconnect, the service sends the current timer with a fresh `serverTime`; `membership.get` includes the timer and the player's private program. The existing [reconnection flow](#game-membership) applies.

A disconnect pauses gameplay without extending the programming deadline. At expiry, the service finalizes programs and sends CLOSED; activation waits until all remaining members are connected.

#### Timer sequence

This sequence shows the timer messages for two players. Public register updates and activation are described in their own sections.

```mermaid
sequenceDiagram
    participant A as Client A
    participant S as Game Service
    participant B as Client B

    A->>S: program.submit {cardIds}
    S-->>A: Acknowledgement: ACCEPTED
    S-->>A: program.finalized (SUBMITTED)
    S-->>B: program.submitted {gameId, playerId: A}
    S-->>A: program.timerChanged (RUNNING)
    S-->>B: program.timerChanged (RUNNING)

    alt B submits before expiry
        B->>S: program.submit {cardIds}
        S-->>B: Acknowledgement: ACCEPTED
        S-->>B: program.finalized (SUBMITTED)
    else Timer expires
        Note over S: Preserve B's selection and fill missing registers
        S-->>B: program.finalized (TIMEOUT)
    end
    S-->>A: program.submitted {gameId, playerId: B}
    S-->>A: program.timerChanged (CLOSED)
    S-->>B: program.timerChanged (CLOSED)
    Note over A,B: Activation follows
```

### Activation

Once all remaining players have finalized programs, the service resolves the five registers in order. Within each register, eligible robots act according to antenna priority. Priority is recalculated after each robot action before the next robot acts.

Each resolved action is emitted to the [public room](#rooms) as:

`robot.actionResolved`

Clients must process resolved actions in the order in which they are received.

The event carries `playerId`, `registerIndex` and `instruction`, so each client reveals that player's register as the action plays.

A movement card can push a chain of robots. A wall or the antenna blocks the whole step. Pushed robots keep their facing direction and pending actions.

Movement resolves one square at a time. Entering a pit or leaving the board starts a reboot. The move stops if the acting robot falls. If a pushed robot falls, the acting robot can continue its move.

Each map has four `REBOOT` tiles. Their `clearanceDirection` is shown as a small rounded triangle on the outgoing edge. The server tries pads from nearest to farthest, with ties in reading order. An occupied pad is usable if its blocker can move one square along the triangle into an empty, safe space without crossing a wall. The blocker keeps its facing. If no pad is usable, the server picks the nearest free safe tile to the closest pad.

Activation waits for each rebooting robot's owner in fall order. The existing `game.decisionsChanged` event includes public fall and landing data for playback. A `startedAction` in the first update plays the acting robot’s card or the simultaneous conveyor arrivals before the fall. The chooser receives a reboot decision in their decision group, which is also restored on reconnect. After the fall finishes, the chooser confirms a cardinal orientation through `game.submitDecisions`.

The final `robot.actionResolved` event includes `position` for the acting robot and `pushedRobots` for any other robots whose position or facing changed. Its `reboots` list records each reboot in fall order and gives the robot, `fellAt` (a pit or a square just off the board), and `landedAt` (the reboot destination). A robot can cross the same pad it lands on. On Test Map, `MOVE_3` south from (13,1) crosses (13,2), falls at (13,4), and lands back at (13,2).

When the final action has `rebootsStaged`, its reboot entries are the report of motion already sent through `game.decisionsChanged`. Apply its final states when the action plays. For each landing, animate any blocker from `clearance.from` to `clearance.to` before the rebooting robot appears with the reported `orientation`. A pushed robot that lands on its original tile and keeps its facing can appear only in `reboots`.

#### Player decisions

Sandbox Routine and Weasel Routine open a decision group when they activate, including
when played through Again or Repeat Routine. The service supports one decision per
activation and waits for that player's answer.
The player receives `game.decisionsChanged` with the ordered `decisionGroup` and its legal
options. Other members receive the same event with only `gameId` and `decisionPlayerId`.
A null `decisionPlayerId` clears the pending status.

Done sends `game.submitDecisions {groupId, answers}`, with one `{decisionId, option}` per
decision. The service validates the full submission against the active group and its owner
before accepting it. Stale or duplicate submissions cannot advance activation again.
The resolved action still uses `robot.actionResolved` for playback.

On reconnect, `membership.get` restores the group in the chooser's private initialization.
Disconnecting preserves the group and pauses the game. Leaving clears the departing
player's group so play can continue.

#### Activation ordering

The antenna is located at the top centre of the board and faces south.

The test board uses:

- position (10, 0)
- direction Math.PI / 2

Robots cannot enter the antenna square.

The priority algorithm calculates the activation order based on the game rules.


### Checkpoint progress
Some tiles hold checkpoints. The demo board places checkpoint 1 at `(10, 6)` and checkpoint 2 at `(8, 9)`.

The `CHECKPOINTS` step of `environment.stepResolved` replaces `player.checkpointProgress`.

### Energy
Some tiles are energy spaces (`Tile.type` `ENERGY`). Each starts the game with one energy cube, shown by `energyCube: true`. Players start with 0 energy, a house rule: the rulebook gives each player 5. `PlayerState.energy` holds a player's current energy, so reconnecting players see it too.

After gears and before checkpoints, the `ENERGY` step of `environment.stepResolved` lists every robot that took a cube that register (2016 Game Guide, pages 8 and 13):

- A robot that ends a register on an energy space that still holds its cube takes it (`source: SPACE`). The space stays empty for the rest of the game.
- A robot that ends the fifth register on an empty energy space takes a cube from the energy bank (`source: BANK`). The bank never runs out.
- A robot takes at most one cube per register.

Each entry carries the player's new `energy` total. A Power Up card gives the acting player one energy; `robot.actionResolved` then carries the new total in `energy`. Players spend energy in the [upgrade shop](#upgrade-shop).

### Upgrade shop
Players spend energy on upgrade cards in the upgrade phase (2016 Game Guide, p. 5). An `UpgradeCard` is either `PERMANENT`, which stays installed for the rest of the game, or `TEMPORARY`, which is used once and then discarded. The shop sells two upgrades so far:

- **Hover Unit** (`HOVER_UNIT`, permanent, cost 1, p. 27): the robot passes over pits during its own card movement but falls in if it ends that move on a pit. Being pushed or carried by a conveyor onto a pit still reboots it.
- **Recharge** (`RECHARGE`, temporary, cost 0, p. 30): gain three energy.

**Refilling the shop.** When the upgrade phase starts, the shop is refilled to one card per player. If the shop is already full, nobody bought last round, so its cards are discarded and a fresh set is dealt. The upgrade deck holds several copies of each card. Discarded and used cards go to an upgrade discard pile, which is shuffled back into the deck when it runs out, so the shop never stays empty.

**Buying in priority order.** Players take turns by priority, using the same antenna rule as activation (p. 4). The service broadcasts

`upgrade.shopChanged {gameId, shop: {cards, buyerId}}`

to the [public room](#rooms) when the shop opens and after every turn. `buyerId` names the player whose turn it is, and is `null` once everyone has had a turn. On their turn a player either buys one card:

`upgrade.buy {cardId}`

or passes with `upgrade.done {}`. Either one ends their turn. A successful purchase pays the card's `cost` from the player's energy, acknowledges `ACCEPTED`, and broadcasts

`upgrade.bought {gameId, playerId, card, energy}`

A purchase is rejected with `NOT_YOUR_TURN`, `CARD_NOT_IN_SHOP` or `NOT_ENOUGH_ENERGY`. It is also rejected with `UPGRADE_SLOTS_FULL` when the player already holds three upgrades of the card's kind. This is a house rule: the rulebook lets the player discard one to make room. Finally, it is rejected with `ALREADY_OWNED` for a permanent upgrade the player already has. Once every player has bought or passed, the next programming round starts as described in the upgrade phase.

**Using a temporary upgrade.** During the programming or activation phase a player uses a temporary upgrade with

`upgrade.use {cardId}`

The effect resolves at once, the card is discarded, and the service broadcasts

`upgrade.used {gameId, playerId, card, energy}`

A robot that rebooted this round may not use upgrades (p. 15), so the request is rejected with `ROBOT_REBOOTED`.

`PlayerState.upgrades` lists each player's upgrades and `PublicGameState.upgradeShop` holds the shop during the upgrade phase, so reconnecting players see both.

### Winning
A player wins when their robot completes the final checkpoint, so `lastCheckpoint` reaches `checkpointCount`. Checkpoints use each robot’s final position. Robots cannot share a space, so only one robot can win. A board without checkpoints has no winner.

This is the `active` → `finished` transition, and it is final. The game ends at once: remaining registers are not resolved and no new hand is dealt. The service broadcasts to the [public room](#rooms):

`game.won {gameId, playerId, username}`

The event follows the final `CHECKPOINTS` step. `PublicGameState.winner` holds the winner's `{playerId, username}`, or `null` while the game runs, so reconnecting players also see the result. The service records the username when the game is won, so it is still sent after the winner has left.

After a win, `program.submit` is rejected with `GAME_FINISHED`. Players leave with `game.leave`, and the game is removed when the last member leaves.

The client shows the winner once the remaining actions have played, with a button to leave the game.

### Aborting
If the service hits a failure it cannot recover from, the game moves straight to `aborted`, from either `active` or `paused`. This is a safety mechanism and not an expected part of play like winning or pausing. Like winning it is game ending and permanent.

The server broadcasts this to the [public room](#rooms) with `game.aborted {gameId}`. See [Errors and rejections](#errors-and-rejections) for the full payload.

### Dealing the next hand

After all five registers have been resolved, the service deals each player a private hand for the next programming round. This is the `activation` → `programming` transition.

Each player receives:

`cards.dealt {gameId, playerId, cards}`

through the player's [private room](#rooms).

A new hand may arrive while the client is still playing animations from the previous activation. The client stores the new hand immediately and enables programming after queued resolved actions have finished playing. If another player starts the shared timer first, the client finishes that playback immediately so the hand becomes available.

The new hand also opens the next programming round, so the client resets every player's registers to five EMPTY slots when its own hand arrives. A player who reconnects after that point gets the reset registers from `membership.get`.

The service sends each private hand before broadcasting `program.timerChanged` with `IDLE` for the new round. If the next round timer starts while a client is still playing the previous round, the client finishes queued actions immediately and makes the new hand available.

### Game sequence

The following sequence shows the general game flow while connected and unpaused. Timer and private finalization messages are shown in the [timer sequence](#timer-sequence).

Both players have received their initial hands through game.started or membership.get.
![Game round sequence](figures/game-round.svg)

Source: [figures/game-round.mmd](figures/game-round.mmd)


### Game Membership

A player's game membership and their authenticated session are both independent of their Socket.IO connection to the server. Losing the connection does not mean losing the player's spot in the game. When the connection is lost, the game is paused and the server rejects further gameplay submissions it receives. The client reflects this by indicating that it is disconnected and disables gameplay until the connection and game state have been restored.

A membership can only be owned by one live connection at a time: the first connection to reclaim it — whether through automatic Socket.IO recovery or an explicit `membership.get {}` — becomes its owner, and a later connection attempting the same claim receives `ALREADY_HAS_MEMBERSHIP` instead, leaving the authenticated session unaffected.

#### Pausing on disconnection
When the server detects that a player has disconnected, it pauses the game. This is the `active` → `paused` transition: no further action executes until the game resumes, including one that was already scheduled when the disconnect was detected. The current game state is preserved, including the current phase (`programming` or `activation`).

The server announces this to the [public room](#rooms):

`game.playerConnectionChanged {gameId, playerId, connected: false, paused: true}`

Currently, the game pauses whenever any client disconnects, regardless of the circumstances. This is being evaluated for changes in a future version: pausing unconditionally on every disconnect could be exploited to stall, and a more restrictive policy for when a disconnect actually triggers a pause may be introduced to prevent this kind of abuse (see issue #221).

#### Voting to remove a disconnected player

While at least one player is connected, the Game Service opens a `KICK_DISCONNECTED_PLAYER` proposal for each disconnected player. The pop-up shows how many players have voted and how many votes are needed. A connected player votes by sending `game.vote {proposalId}`. A kick requires two-thirds of the connected players to vote in favour, rounded up.

When a player leaves, disconnects, or reconnects, the service recalculates the threshold. Open proposals keep their IDs and the votes of players who remain connected. A voter who disconnects can vote again after reconnecting. A single departure can lower the threshold enough for several proposals to pass.

If the target reconnects, the service closes their proposal. If everyone disconnects, the service closes all proposals. Later proposals start with new IDs and zero votes.

The service broadcasts the current list of proposals and their tallies in `game.votesChanged`. When a kick passes, the service removes the player's membership and robot and sends `game.playerLeft` with the current pause state before broadcasting the updated list. Play resumes once all remaining players are connected.

#### Restoring the connections

After an unexpected connection loss, the client attempts to reconnect automatically through Socket.IO. If Socket.IO can reestablish the connection, it will try to replay missed events through its [connection state recovery mechanism](https://socket.io/docs/v4/connection-state-recovery).

There are two possible outcomes:

1. Connection state recovery succeeds and missed events are replayed.
2. Connection state recovery fails, so the client establishes a new authenticated Socket.IO connection and calls `membership.get` to obtain a fresh authoritative snapshot.

##### Successful connection state recovery 
If recovery succeeds, Socket.IO replays the missed events. The client applies them in order on top of its retained local game state.

![Successful connection state recovery sequence](figures/reconnect-recovery-success.svg)

After connection recovery, a client with an unacknowledged or failed register save requests `membership.get` before enabling programming. It restores the authoritative private selection or finalized program from that snapshot.

Source: [figures/reconnect-recovery-success.mmd](figures/reconnect-recovery-success.mmd)

##### Failed connection state recovery
If state recovery is unsuccessful, the client reinitializes by sending `membership.get {}`, the same command used for normal game initialization. If the user is still a game member, the server reattaches the connection to their existing player membership and returns the current authoritative state through `IN_GAME {initialization, user}`. The client replaces its local game state with this initialization before processing further game events.

![Failed connection state recovery sequence](figures/reconnect-recovery-failure.svg)

Source: [figures/reconnect-recovery-failure.mmd](figures/reconnect-recovery-failure.mmd)

The game remains paused while any remaining player is disconnected. If the last disconnected player reconnects, `game.playerConnectionChanged` carries `paused: false`. If a vote removes that player, `game.playerLeft` carries the current pause state. The client closes the disconnect pop-up when play resumes.

A player removed by a vote cannot recover buffered events from their former game rooms. On reconnect, `membership.get` returns `NO_MEMBERSHIP {user}` and the client returns to lobby browsing.

#### Leaving a game

An explicit `game.leave {}` removes the owning connection's player and robot, frees the occupied tile, and revokes its public/private room access. Remaining members receive `game.playerLeft {gameId, playerId, robotId}` through the [public room](#rooms). A disconnected player remains a member: disconnecting is not leaving.

## Errors and rejections

Most commands acknowledge failures with a specific outcome string rather than throwing. See [AsyncAPI](asyncapi.yaml), with a [rendered reference](asyncapi.html), for the exact payload shapes and the full set of rejection codes per command.

If an unexpected service failure makes gameplay unrecoverable, members receive `game.aborted {gameId}` through the [public room](#rooms), and the game ends permanently.

## Register-end environment

After all robots execute their cards, the server resolves the implemented board
effects in rulebook order. Each step uses the board state left by the previous
step and applies its changes together. The client plays the results in server order.

The conveyor passes run blue, blue, then green. Each pass with movement emits
one `environment.stepResolved` event of kind `CONVEYORS`, with final robot poses
and any reboots. For simultaneous falls, the server assigns reboot destinations
by the fall squares in board reading order. A robot rebooted by a belt sits out
the remaining conveyor passes in that register and loses its remaining program
for the round.

`Robot actions → Board effects → Next register or hand`
