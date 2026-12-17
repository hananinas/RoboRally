# RoboRally domain model

Authors:
- Malte Janssen - s254294
- Eirik Sigurstein - s242338
- Bence Gattyan - s204773
- Nathan Dane - s244832

The diagram shows how users enter a game, how players program robots and how games share a course.

```mermaid
classDiagram
    direction TB

    class User
    class Game {
        phase: GamePhase
        currentRegister: 1–5
    }
    class Lobby {
        capacity
    }
    class LobbyMember {
        robot design
        colour
    }
    class Register {
        number: 1–5
    }
    class Deck
    class Player {
        energy: int
        lastCheckpoint: int
        hand: Card [0..9]
    }
    class Board
    class Robot {
        facing: Direction
    }
    class GamePhase {
        <<enumeration>>
        Programming
        Activation
        Upgrade
    }
    class Card {
        instruction
        /isDamage: Boolean
    }
    class Tile {
        position: x, y
        wall sides: Direction [0..4]
        feature: TileFeature [0..1]
    }
    class PriorityAntenna["Priority Antenna"] {
        facing
    }
    class Direction {
        <<enumeration>>
        North
        East
        South
        West
    }
    class Checkpoint {
        number: positive integer
    }
    class TileFeature {
        <<enumeration>>
        Pit
        Conveyor
        Gear
        Push panel
        Starting position
        Reboot location
        Board laser
        Energy space
    }

    User "1" -- "0..1" LobbyMember : has
    LobbyMember "1..*" --* "1" Lobby : belongs to
    User "1" -- "0..*" Player : participates as
    Lobby "0..*" -- "1" Board : selects course
    Player "0..*" -- "1" Game : plays in
    Game "0..*" -- "1" Board : uses
    Player "1" *-- "5 {ordered}" Register : has registers
    Player "1" *-- "1" Deck : owns
    Player "1" -- "1" Robot : controls
    Register "0..1" -- "0..1" Card : holds
    Deck "0..1" -- "0..*" Card : draw pile
    Deck "0..1" -- "0..*" Card : discard pile
    Board "1" *-- "1..*" Tile : contains
    Robot "0..*" -- "1" Tile : occupies (max 1 per game)
    Board "1" *-- "1" PriorityAntenna : contains
    Tile "1" -- "0..1" PriorityAntenna : locates
    Tile "1" *-- "0..1" Checkpoint : contains
    Tile ..> TileFeature
    Game ..> GamePhase
    Tile ..> Direction

    style User fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style LobbyMember fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style Lobby fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style Player fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style GamePhase fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style Game fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style Robot fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style Board fill:#EEF4EE,stroke:#465D70,color:#172A3C
    style Tile fill:#EEF4EE,stroke:#465D70,color:#172A3C
    style PriorityAntenna fill:#EEF4EE,stroke:#465D70,color:#172A3C
    style Checkpoint fill:#EEF4EE,stroke:#465D70,color:#172A3C
    style Direction fill:#EEF4EE,stroke:#465D70,color:#172A3C
    style TileFeature fill:#EEF4EE,stroke:#465D70,color:#172A3C
    style Register fill:#F5F0FA,stroke:#465D70,color:#172A3C
    style Card fill:#F5F0FA,stroke:#465D70,color:#172A3C
    style Deck fill:#F5F0FA,stroke:#465D70,color:#172A3C
```

Blue identifies the game and its participants, purple marks programming concepts, and green covers the board and spatial concepts.

## Domain constraints

### Participation

A user can be active in one lobby, game or saved-game assembly at a time and hold seats in several saved games. An assembly brings players together to resume a saved game. Each user has at most one player per game.

The lobby owner is a member. Membership ranges from one person to the lobby’s capacity. Members choose robot designs and distinct colours.

### Board and occupancy

Games can share a board layout. Each game tracks its own robot positions and remaining energy cubes. A tile holds at most one robot per game. Robots cannot occupy the priority antenna’s tile.

Robot facing and wall sides use the four cardinal directions. Each tile has at most one feature and one checkpoint. A checkpoint can occupy ordinary floor or share a tile with a conveyor or board laser.

### Players and programming

Each player controls one robot and has a private deck, a hand and five ordered registers. A register may be empty while the player drafts a program. Only activation has a current register, numbered 1–5.

## Game rules

The owner can start when all lobby members are connected. Starting closes the lobby and assigns each member a player on the selected course. Each round begins with programming, followed by activation and, unless someone wins, the upgrade phase.

### Programming

Players draw up to nine cards and choose five distinct cards from their hand. Cards may share an instruction, but Again cannot occupy the first register. Players discard unused cards on submission. The discard pile replenishes the draw pile when needed.

The first submission starts a 30-second timer if anyone still needs to submit. Later submissions do not restart it. Activation begins when everyone has submitted or the game completes unfinished programs at the deadline.

### Information visibility

Players see their own hand and draft. Opponents can see which registers are filled. The server withholds each instruction until the robot begins that action, when the interface reveals the card. Being pushed does not reveal a robot’s card.

### Activation and priority

Within each register, the eligible robot closest to the antenna by Manhattan distance acts first. Ties follow clockwise order from the antenna’s facing, then roster order. The game recalculates priority after each action.

### Special programming cards

Sandbox Routine lets the player choose a move or turn. Weasel Routine offers turns only. Speed Routine moves three spaces. Repeat Routine and Again repeat a previous instruction and prompt for a fresh choice if needed. Repeat Routine has no effect in register 1. Power Up grants one energy.

### Board effects and victory

After the robots act, fast conveyors run twice and slow conveyors once. Push panels, gears, board lasers and robot lasers follow in that order. Robots then collect energy and check their next numbered checkpoint. Ending a register on the final checkpoint in sequence wins the game.

### Movement, damage and reboots

Robots move one tile at a time and can push one other robot per step. A wall, the antenna or a second blocking robot stops the step.

Laser hits add damage cards to the player’s discard pile. Entering a pit, leaving the board or playing a Worm triggers a reboot. The robot returns to a safe position, loses its remaining actions for the round and takes two damage cards if available. Its player chooses a new facing.
