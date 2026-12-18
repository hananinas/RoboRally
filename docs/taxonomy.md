Author: Charlie Goddard -s245415

Robo Rally - Noun and Verb Taxonomy

# Purpose
## Purpose

This taxonomy describes our multiplayer web application of RoboRally. It uses the project’s terminology for the game domain, lobby and saved-game flows, and player-facing controls.

## Core domain nouns

| Term | Meaning and data associations |
| --- | --- |
| Game | A race with a board, roster, current round, lifecycle state and eventual outcome. |
| Player | A participant in a particular game, linked to a user, an assigned robot, a private deck and hand, registers, energy and checkpoint progress. |
| Robot | The piece assigned to a player. Its board position, facing, selected design and colour describe how it appears in play. |
| Map | A named racing course with a board layout, preview icon, difficulty, game length and availability. |
| Board | The playable grid for a map, with tiles, walls, numbered checkpoints, start tiles, reboot tiles and a priority antenna. A coordinate missing from the grid is off-board. |
| Board layout | The stored description of playable areas, antenna, starts, reboots, walls and other board features used to build a board. |
| Tile | One playable square at a grid position, with a tile kind, optional walls and, where applicable, a checkpoint number. |
| Position | Integer grid coordinates `x` and `y`. |
| Direction | North, east, south or west. The shared payload calls this orientation. |
| Round | One ordered set of five registers. A round can end early if every remaining robot has rebooted. |
| Phase | Programming, activation or upgrade. A paused game retains its phase. |
| Game lifecycle state | Active, paused, finished, abandoned or aborted. |
| Robot program | The five cards a player submits for the round, in register order. |
| Register | One of five card positions. The UI numbers them 1–5. The event payloads use indices 0–4. |
| Priority | The next eligible robot is chosen after each action using the current positions and the priority antenna. |
| Priority antenna | Position and angle used for activation priority. The antenna square also blocks movement into it and stops laser beams. |
| Checkpoint progress | The most recent numbered checkpoint reached in sequence by a player, tracked as `lastCheckpoint`. |
| Energy cube | A unit of energy earned from an energy tile, the energy bank or a Power Up card. |
| Energy bank | An unlimited source of one cube for a robot on an already empty energy tile during the fifth register. |
| Timer | The first accepted program starts a shared 30-second programming countdown. The server finalizes unfinished programs at the deadline, including while a game is paused. |
| Winner | The player whose robot first completes the final checkpoint. The result retains the player ID and username. |

## Board element nouns

| Term | Meaning |
| --- | --- |
| Board element | A feature on the board, represented by a tile type, tile data or a board-level feature. |
| Start tile | Numbered starting position. Robots take tiles in roster order and initially face north. |
| Reboot tile | Reboot destination with a clearance direction for moving a blocking robot aside when possible. |
| Reboot token | The symbol for a reboot tile. Its arrow shows the tile’s clearance direction. |
| Board edge | The boundary between a playable tile and a missing tile. A robot moving off the board reboots. |
| Conveyor belt | Moves robots in its exit direction in simultaneous passes. Blue belts have two passes and green belts have one. Conflicting destinations, swaps, walls and occupied destinations can prevent movement. |
| Rotating conveyor belt | A curved or merging layout can change a robot’s facing when the robot is carried through a matching turn onto another belt. |
| Push panel | Pushes one space in its configured direction when the current register matches its active register numbers. |
| Gear | Rotates a robot a quarter turn clockwise or counterclockwise. |
| Board laser | Fires at a strength of one to three. A robot hit receives one SPAM card per point of strength when the supply permits. |
| Robot laser | An eligible robot fires forward at strength one during the robot-laser step. A hit awards damage through the shared supply. |
| Laser beam | A traced shot with an origin, direction, strength, length and endpoint. It ends at a robot, wall, antenna or board edge. |
| Pit | Immediately triggers a reboot when a robot enters it. |
| Energy space | An `ENERGY` tile that starts with one cube. Once emptied, it can award bank energy in register five. |
| Checkpoint | Counts when a robot is on the tile during the checkpoint step and the number is the next one required. |
| Wall | Blocks movement, pushing and laser fire across a boundary when either adjoining tile has a wall on that side. |
| Empty space | An `EMPTY` tile, which can still carry wall or checkpoint data. |

## Card nouns

| Term | Meaning |
| --- | --- |
| Card | One card instance with an ID and an instruction. |
| Instruction | The command printed on a card. Resolution can produce a different concrete action. |
| Programming card | A command used to program a robot for a register. |
| Move card | Move 1, Move 2 or Move 3. |
| Turn card | Turn Left, Turn Right or U-Turn. |
| Back Up card | Moves one space backward while retaining the robot’s facing. |
| Power Up card | Adds one energy cube to the player’s reserve. |
| Again card | Repeats the previous register’s instruction. A repeated interactive routine asks for a fresh choice. Again cannot be placed in register one. |
| Special programming card | Sandbox Routine, Weasel Routine, Speed Routine and Repeat Routine. Each starts in the player’s private deck. |
| Sandbox Routine | Offers Move 1, Move 2, Move 3, Back Up, Turn Left, Turn Right and U-Turn. |
| Weasel Routine | Offers Turn Left, Turn Right and U-Turn. |
| Speed Routine | Resolves automatically as Move 3. |
| Repeat Routine | Repeats the preceding register. It asks again for an interactive routine and has no effect in register one. |
| Damage card | SPAM, Trojan Horse, Worm or Virus. Awarded cards enter the recipient’s discard pile and can later be dealt and programmed. |
| SPAM | Causes a replacement card to be drawn and resolved when played. |
| Worm | Immediately reboots the robot and cancels its remaining program for the round. |
| Virus | Awards Virus to the other robots within six Manhattan grid steps, then draws a replacement. |
| Trojan Horse | Awards the acting player two SPAM cards, subject to supply and substitution, then draws a replacement. |
| Replacement card | Card drawn from the player’s deck to resolve a register after applicable damage. A drawn damage card is resolved before drawing again. |

## Collections and supporting nouns

| Term | Meaning |
| --- | --- |
| Programming deck | Each player’s private deck, with a draw pile and a discard pile. |
| Draw pile | Cards available for a random draw. The discard pile replenishes it when exhausted. |
| Discard pile | Unused or completed cards and newly awarded damage cards awaiting recycling. |
| Hand | Cards available to program. The service deals up to nine per round. |
| Damage card pile | The finite stock for one of the four damage types, tracked by type in `DamageSupply`. |
| Energy reserve | The number of energy cubes held by the player. It starts at five. |
| Line of sight | A straight laser path checked for the first robot, wall, antenna or board edge. |
| Activation order | Robot actions use antenna priority. The environment steps then run in this order within the register: blue belts twice, green belts, push panels, gears, board lasers, robot lasers, energy and checkpoints. |
| Priority order | Eligible robots are ordered by Manhattan distance, then clockwise angle measured from the antenna’s orientation, then roster order for exact ties. |
| Course difficulty | A stored label used to group maps in the lobby browser. |
| Game length | An estimated length label for a map, such as Short, Medium or Long. |
| Roster | Players and their assigned robots in game order. Roster order also breaks exact priority ties. |
| Robot placement | The relationship between a robot and an occupied board position. |
| Push limit | A moving robot can push at most one other robot. A line requiring more blocks the move. |

## Multiplayer, saved-game and interface nouns

| Term | Meaning |
| --- | --- |
| User account | A signed-in identity that can join lobbies and hold game seats. |
| Membership | The user’s current attachment to a lobby, a live game or an assembly. |
| Lobby | The waiting area where users join, select robots and start a race on the chosen map. |
| Lobby owner | The member who can start a lobby. Ownership passes to the next earliest member when the owner leaves. |
| Lobby capacity | Maximum seats in a lobby, limited by start tiles and the number of available colours. |
| Robot design | A selectable robot appearance, identified independently of the robot instance in a match. |
| Robot colour | A selectable colour assigned to a robot, exclusive within its lobby. |
| Seat | A player’s place in the lobby or game. Saved-game seats link users to the race they can reopen or view in history. |
| Seat presence | Connected, reconnecting or absent in a saved-game assembly. |
| Saved game | A resumable race stored at the start of a programming round after hands are dealt. |
| Game snapshot | Saved round state or live state used to restore or initialize play. Live initialization includes the receiving player’s private hand and program. |
| Assembly | The waiting area where saved-game seat holders gather before continuing a race. |
| Assembly owner | The user who reopened the race and can start the assembly, confirming any absent seats to remove. |
| Past game | A completed, abandoned or aborted race shown in Past games for its seat holders. |
| Vote proposal | A proposal to remove a disconnected player or adjourn the race. Connected players may cast or withdraw support. |
| Public register | A register displayed as empty, filled with its card hidden, or revealed when its action is resolved. |
| Pending decision | A choice for a particular player involving a routine action, a replacement damage type or reboot facing. |
| Decision group | An identified group of pending choices submitted together by the owning player. |
| Player Interaction Console | Displays the owning player’s possible choices and the waiting player’s name to other participants. |
| Register panel | Shows the local player’s five slots and programming controls. |
| Programming hand | Shows cards available to assign to registers. |
| Player panel | Shows the local player’s identity, robot colour, energy, damage counts and checkpoint progress. |
| Other players panel | Shows other players’ status, public registers, energy and checkpoint progress. |
| Upgrade phase | After activation, every remaining player marks Done before the next hands are dealt. |
| Disconnect overlay | Shows that the race is paused and identifies the disconnected player or players. |
| Game menu | Provides account settings, logout and applicable game controls, including leaving and adjourning. |
| Robot playback | Animates resolved movements, board effects, laser shots and reboots in the received order. |
| Final standings | Ranks the winner first and other displayed players by checkpoint progress. |

## Game lifecycle verbs

- create game
- choose map
- add player
- choose robot
- choose robot colour
- build board from layout
- place robots
- start game
- start round
- advance phase
- end round
- check win condition
- declare winner
- end game
- save round snapshot
- leave game
- abandon game when the last player leaves
- abort game on unrecoverable failure
- show final standings
- determine priority
- calculate distance from antenna
- compare robot positions
- resolve a priority tie
- order players
- recalculate priority after each action

## Account, lobby and saved-game verbs

- sign up
- log in
- log out
- browse lobbies
- create lobby
- join lobby
- leave lobby
- transfer lobby ownership
- disconnect
- pause game on disconnection
- reconnect
- recover game state
- resume paused game
- cast or withdraw vote
- remove disconnected player by vote
- adjourn game by vote
- browse saved games
- reopen saved game
- assemble saved-game players
- confirm removal of absent seats
- continue saved game
- browse past games


## Upgrade phase verbs

- mark upgrade phase done
- deal next hand after all remaining players are done

## Programming phase verbs

- draw programming cards
- replenish deck
- inspect hand
- select card
- program robot
- assign card to register
- arrange program
- undo or redo register edit
- clear registers
- save register selection
- lock program
- discard unused cards
- start timer
- run out of time
- fill unfinished registers from the hand

## Activation phase verbs

- reveal register
- determine activation order
- activate register
- execute programming card
- carry out action
- repeat previous register instruction
- choose routine action
- submit decisions
- activate board elements
- fire board lasers
- fire robot lasers
- collect energy
- complete checkpoint
- proceed to next register
- discard executed cards
- cancel remaining programming
- animate resolved action

## Movement and interaction verbs

- move forward/backward
- enter/leave space
- rotate left/right
- make a U-turn
- face a direction
- stop movement
- block movement
- pass over a space
- land on a space
- occupy a space
- move off the board
- fall into a pit
- collide
- push robot
- bump into robot
- shoot robot
- hit robot

## Board element verbs

| Element | Important verbs |
| --- | --- |
| Conveyor belt | activate, move, rotate, stop at blocked space, cancel conflicting moves |
| Push panel | check register number, activate, push, cancel conflicting pushes |
| Gear | activate, rotate |
| Laser | establish line of sight, trace path, block, fire, hit, deal damage |
| Energy space | check for cube, collect cube, become empty, supply fifth-register energy |
| Checkpoint | verify order, complete, record progress, check final checkpoint |
| Pit or board edge | fall, leave board, trigger reboot |

## Damage and reboot verbs

- deal damage
- receive damage
- draw damage card
- add damage card to discard pile
- program damage card
- execute damage effect
- replace damage card with a random card
- return damage card to its supply
- infect nearby robot
- choose substitute damage type
- trigger reboot
- take two SPAM cards
- discard remaining registers
- locate reboot tile
- clear an occupied reboot tile
- stage reboots in fall-square order
- place robot on reboot tile
- choose a new direction
- resume in the next round

**Source:** Robo Rally Game Guide (<http://media.wizards.com/2017/rules/roborally_rules.pdf>)