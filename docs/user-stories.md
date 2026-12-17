Author: Eirik Sigurstein - s242338

# User stories
> “As a \[role\], I want \[goal\] so that \[reason\].”

## V0

### Start a playable game

As a player, I want to start with a board and a robot so that I can begin programming the robot immediately.

- A board is available when the game starts.
- The board consists of empty tiles.
- A robot is placed on the board.
- The robot has a position and a facing direction.

### Maintain the game state

As the game service, I want to keep track of the board and robot state so that each action can continue from the result of the previous action.

- The robot has a current position.
- The robot has a current facing direction.
- Changes to the robot become part of the current game state.

### Program the robot

As a player, I want to arrange and submit five programming cards in a chosen order so that I can decide what my robot will do during the activation phase.

- Five register positions are available.
- Each register contains either `Move 1` or `Turn Left`.
- The order of the five cards is clear before submission.
- The completed program can be submitted.

### Receive a program

As the game service, I want to receive the player's program so that I can execute the chosen actions during the activation phase.

- A program consists of five cards.
- The chosen card order is preserved.
- The received program is used for the next activation phase.

### Execute the programmed actions

As the game service, I want to execute the programmed actions in register order so that the robot follows the program selected by the player.

- Register 1 executes first and register 5 executes last.
- `Move 1` moves the robot one tile in the direction it is facing.
- `Turn Left` rotates the robot 90 degrees to the left.
- Each register uses the state resulting from the previous register.

### Show the current game state

As the game client, I want to present the current board and robot state so that the player can see what is happening in the game.

- The board is displayed as a grid.
- The robot is displayed on its current tile.
- The robot's facing direction is visible.
- Changes to the game state are reflected in the displayed board.

### Receive game changes

As the game client, I want to receive changes to the game state so that the displayed game stays up to date while the program executes.

- Robot movement is reflected in the client.
- Robot rotation is reflected in the client.
- Changes appear without manually reloading the page.

### Continue playing

As a player, I want to create another program after the current one has finished so that I can continue controlling the robot.

- After all five registers have executed, another programming phase begins.
- The robot keeps its resulting position and facing direction.
- The programming and activation cycle can continue repeatedly.


## V1

### V1-01 - Register as a user

As a user, I want to create an account, so that I can participate under a recognized identity.

### V1-02 - Prepare a shared game

As a player, I want to join a lobby and see the game setup, so that I can start a game with other participants.

### V1-03 - Control my own robot

As a player, I want to program my own robot independently, so that my decisions determine its actions.

### V1-04 - Resolve a shared round

As a player, I want all participants to observe the same resolved actions, so that we play a consistent shared game.

### V1-05 - Navigate walls and obstacles

As a player, I want walls to block my robot's movement, so that I must plan my route around obstacles on the board.

### V1-06 - Resolve falls consistently

As a player, I want pits and board edges to have consistent consequences, so that I can anticipate the risks of movement.

### V1-07 - Track checkpoint progress

As a player, I want to see my robot's checkpoint progress, so that I can plan my route through the racing course.


## V2

### Implemented

#### V2-01 - Win the race

As a player, I want the game to end when a robot reaches the final checkpoint, so that the winner is clearly determined and visible to everyone.

Implemented scope: the game end is shown on the board instead of in a popup. The camera moves to the winning robot, which celebrates on the final checkpoint; a banner names the winner, final standings rank everyone by checkpoints collected, and players can keep looking at the board until they choose to leave.

#### V2-04 - Sign up and log in

As a user, I want to register and log in using an external identity provider, so that I can participate under my own authenticated identity.

#### V2-05 - Pick a game and board

As a player, I want to configure my game, so that I can play how I like.

Implemented scope: choosing a board and naming a lobby.

#### V2-08 - Browse available games

As a user, I want to see a list of available games to join, so that I can choose which game to play.

### Moved to V3

These stories were moved to V3, including the remaining work on partially implemented stories. Their original V2 IDs are retained for reference.

#### V2-02 - Board effects and push

As a player, I want conveyor belts and robot pushing to affect robot positions consistently, so that I can predict how my robot interacts with the board and other players.

A robot can push one robot at a time. A step is blocked when another robot occupies the square behind the pushed robot. Blue belts move robots up to two squares, then green belts move robots up to one square.

#### V2-03 - Interactive commands

As a player, I want to choose the effect of interactive commands during activation, so that I can make decisions that influence my robot's actions.

Supported scope: Sandbox Routine and Weasel Routine offer their allowed movement/turn
choices below the filled registers. Activation waits for the owner, validates their
choice, resolves it once, and continues in the normal priority order. Reconnection restores
the outstanding decision. Speed Routine and Repeat Routine resolve automatically.
Energy Routine and SPAM Folder are deferred. See [Cards](game_model_UML.md#special-programming-cards)
and [Interactive card choices](communication/communication.md#interactive-card-choices).

#### V2-06 - Resume a saved game

As a player, I want to resume a saved game after a server restart, so that I can continue playing without losing my progress.

#### V2-07 - Game animations

As a player, I want to see robot movements, rotations, and board effects animated, so that I can more easily follow what happens during each register.

Robot movement, turns, pushing, conveyor passes, and reboots are animated. Push-panel and laser animations remain pending.


## V3

### V3-01 - Rotate on gears

As a player, I want gears to rotate my robot at the appropriate point during activation

### V3-02 - Add a board from a definition

As a game maintainer, I want to add a playable map without having to make code changes or restart the server

### V3-03 - Choose my robot and colour

As a player, I want to choose an available robot figure and colour before the game starts, so that I can personalise my robot and recognise it on the board.

### V3-04 - Ride working conveyors

As a player, I want conveyor belts to move my robot predictably so that I can plan a route that uses them.


## V4

### V4-01 - Find and resume a saved race

As a player, I want to find my non active and unfinished games so I can resume them at a later point

### V4-02 - Game History

As a player, I want to see my past games and see some basic information such as who won and who participated

### V4-03 - Choose the lobby size

As a lobby owner, I want to set one target player count within the board's capacity.

### V4-04 - Fill timed-out registers from the draw pile

As a player, I want the timer to fill my empty registers with cards from my own draw pile so that the cards I already placed stay in order and the race continues.

### V4-05 Energy Cubes

As a player I want to be able to collect energy cubes from the board.

### V4-06 - Simplified Upgrade Phase

As a player I want to be able to use energy I collected to purchase upgrade cards during the upgrade phase. The set of available cards will be limited to a subset of the rulebooks cards.

### v4-07 - Consistent and polished UI/UX

As a player, I want my interactions with the client to be intuitive. 

### v4-08 - Lobby Readiness

As a player, I want to be able to decide when I am ready for the game to start. I don't want the owner to be able to decide when a game starts while I am getting ready
