# RoboRally domain model

Authors:
- Malte Janssen - s254294
- Eirik Sigurstein - s242338
- Bence Gattyan - s204773
- Nathan Dane - s244832

The conceptual model shows how users start games, how players program robots and how games share a board layout.

```mermaid
classDiagram
    direction TB

    class User {
        username: String
    }
    class DamageSupply {
        spamRemaining: Integer = 38
        trojanHorseRemaining: Integer = 12
        wormRemaining: Integer = 6
        virusRemaining: Integer = 18
    }
    class UpgradeShop
    class UpgradeCard {
        upgrade: UpgradeName
        /kind: UpgradeKind
        /cost: Integer
    }
    class Game {
        phase: GamePhase
        status: GameStatus
        currentRegister: Integer [0..1]
    }
    class Lobby {
        capacity: Integer
    }
    class LobbyMember {
        robotDesign: String
        colour: String
    }
    class Register {
        number: Integer
    }
    class Deck
    class Player {
        energy: Integer
        lastCheckpoint: Integer
    }
    class Board
    class Robot {
        facing: Direction
    }
    class Card {
        instruction: Instruction
        /isDamage: Boolean
    }
    class Tile {
        x: Integer
        y: Integer
        wallSides: Direction [0..4]
        feature: TileFeature [0..1]
    }
    class PriorityAntenna["Priority Antenna"] {
        facing: Angle
    }
    class Checkpoint {
        number: Integer
    }

    Lobby "0..1" -- "1" LobbyMember : owner
    User "1" -- "0..1" LobbyMember : membership
    LobbyMember "1..*" --* "1" Lobby : members
    User "1" -- "0..*" Player : participates as
    Lobby "0..*" -- "1" Board : selects course
    Game "1" -- "0..*" Player : players
    Game "0..1" -- "0..1" Player : winner
    Game "1" *-- "1" DamageSupply : damage supply
    Game "1" *-- "1" UpgradeShop : upgrade shop
    UpgradeShop "0..1" -- "0..*" UpgradeCard : for sale
    UpgradeShop "0..1" -- "0..*" UpgradeCard : draw pile
    UpgradeShop "0..1" -- "0..*" UpgradeCard : discard pile
    Player "0..1" -- "0..*" UpgradeCard : owns
    Player "0..1" -- "0..10" Card : hand
    Game "0..*" -- "1" Board : board layout
    Player "1" *-- "5 {ordered}" Register : registers
    Player "1" *-- "1" Deck : deck
    Player "1" -- "1" Robot : controls
    Register "0..1" -- "0..1" Card : holds
    Deck "0..1" -- "0..*" Card : draw pile
    Deck "0..1" -- "0..*" Card : discard pile
    Board "1" *-- "1..*" Tile : tiles
    Robot "0..*" -- "1" Tile : occupies
    Board "1" *-- "1" PriorityAntenna : priority antenna
    Tile "1" -- "0..1" PriorityAntenna : locates
    Tile "1" *-- "0..1" Checkpoint : checkpoint

    style DamageSupply fill:#F5F0FA,stroke:#465D70,color:#172A3C
    style UpgradeShop fill:#F5F0FA,stroke:#465D70,color:#172A3C
    style UpgradeCard fill:#F5F0FA,stroke:#465D70,color:#172A3C
    style User fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style LobbyMember fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style Lobby fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style Player fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style Game fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style Robot fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style Board fill:#EEF4EE,stroke:#465D70,color:#172A3C
    style Tile fill:#EEF4EE,stroke:#465D70,color:#172A3C
    style PriorityAntenna fill:#EEF4EE,stroke:#465D70,color:#172A3C
    style Checkpoint fill:#EEF4EE,stroke:#465D70,color:#172A3C
    style Register fill:#F5F0FA,stroke:#465D70,color:#172A3C
    style Card fill:#F5F0FA,stroke:#465D70,color:#172A3C
    style Deck fill:#F5F0FA,stroke:#465D70,color:#172A3C
```

Blue identifies the game and its participants, purple marks programming and upgrades, and green covers the board and spatial concepts.

## Enumeration types

```mermaid
classDiagram
    direction TB

    class GamePhase {
        <<enumeration>>
        Programming
        Activation
        Upgrade
    }
    class GameStatus {
        <<enumeration>>
        Active
        Paused
        Finished
        Abandoned
        Aborted
    }
    class UpgradeKind {
        <<enumeration>>
        Permanent
        Temporary
        Routine
    }
    class Direction {
        <<enumeration>>
        North
        East
        South
        West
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

    style Direction fill:#EEF4EE,stroke:#465D70,color:#172A3C
    style GamePhase fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style GameStatus fill:#EAF4FA,stroke:#465D70,color:#172A3C
    style UpgradeKind fill:#F5F0FA,stroke:#465D70,color:#172A3C
    style TileFeature fill:#EEF4EE,stroke:#465D70,color:#172A3C
```

Instruction identifies the action printed on a programming, damage or routine card. UpgradeName identifies an available robot upgrade or routine. Angle is measured in radians clockwise from east.

## Domain constraints

### Participation

A user can participate in at most one lobby or ongoing game at a time. Each user has at most one player per game.

An active game has at least one player. Only a finished game has a winner, who must be one of its players. The phase records the current or last phase of play independently of the game’s status.

Each lobby has exactly one owner drawn from its members. Membership ranges from one person to the lobby’s capacity. Members choose robot designs and distinct colours.

### Board and occupancy

Games can share a board layout. Each game tracks its own robot positions and remaining energy cubes. Each robot occupies a tile on its game’s board. A tile holds at most one robot per game. Robots cannot occupy the priority antenna’s tile.

Conveyors have a direction, layout and speed. Gears have a rotation, push panels a direction and active registers, and board lasers a direction and beam count.

Robot facing and wall sides use the four cardinal directions. Checkpoint numbers are positive. Each tile has at most one feature and one checkpoint. A checkpoint can occupy ordinary floor or share a tile with a conveyor or board laser.

### Players and programming

Each player controls one robot and has a private deck, a hand and five ordered registers numbered 1–5. A register may be empty while the player drafts a program. During activation the current register is numbered 1–5. Otherwise it is absent. Each game has a finite damage supply shared by its players. The values in DamageSupply are initial counts. No count can fall below zero.

While drafting, a register may reference a card still in its player's hand. On submission, the selected cards leave the hand and remain in the registers. A card cannot be in both the draw pile and the discard pile at the same time.

A single upgrade card may be in at most one location at a time: the cards for sale, the upgrade draw pile, the upgrade discard pile or a player's owned upgrades. Ownership and the shop belong to the same game.

## Game rules

The lobby owner can start the game when all lobby members are connected. Starting closes the lobby and assigns each member a player on the selected course. Each round begins with programming, followed by activation and, unless someone wins, the upgrade phase.

### Programming

Players draw up to nine cards, or ten with Memory Stick. They choose five distinct cards from their hand. Cards may share an instruction, but players cannot select Again for register 1. If drawn as a replacement in register 1, Again causes another draw. Players discard unused cards on submission. When the ordered draw pile runs out, the player shuffles the discard pile to replenish it.

The first submission starts a 30-second timer if anyone still needs to submit. Later submissions do not restart it. Activation begins when everyone has submitted or the game completes unfinished programs at the deadline.

### Information visibility

Players see their own hand and draft. Opponents can see which registers are filled. The server withholds each instruction until the robot begins that action, when the interface reveals the card. Being pushed does not reveal a robot’s card.

### Activation and priority

Within each register, the eligible robot closest to the antenna by Manhattan distance acts first. Ties follow clockwise order from the antenna’s facing, then roster order. The game recalculates priority after each action.

### Special programming cards

Sandbox Routine lets the player choose a move or turn. Weasel Routine offers turns only. Speed Routine moves three spaces. Repeat Routine and Again repeat a previous instruction and prompt for a fresh choice if needed. Repeat Routine has no effect in register 1. Energy Routine and Power Up each grant one energy. Starting decks contain one Power Up and no routines.

### Board effects and victory

After the robots act, fast conveyors run twice and slow conveyors once. Push panels, gears, board lasers and robot lasers follow in that order. Robots then collect energy and check their next numbered checkpoint. Ending a register on the final checkpoint in sequence wins the game.

### Movement, damage and reboots

Robots move one tile at a time. A step can push a chain of robots. If a wall or the antenna blocks any robot in the chain, none of them move.

Laser hits add damage cards to the player’s discard pile. Entering a pit, leaving the board or playing a Worm triggers a reboot. The robot returns to a safe position, loses its remaining actions for the round and takes two damage cards if available. Its player chooses a new facing.

### Upgrade phase

Each game has its own upgrade shop. At the start of the upgrade phase, the shop refills to one offer per player if enough cards are available. If nobody bought an upgrade in the previous round, all unsold offers are replaced. In priority order, each player may spend energy to buy one card or pass. Each player may hold up to three permanent and three temporary upgrades. Duplicate permanent upgrades are prohibited. Routines do not count towards either limit.

Permanent upgrades stay installed, and temporary upgrades are discarded after use. Buying a routine adds the corresponding programming card to the player's discard pile.

Recharge grants three energy when used. Hover Unit lets a robot cross pits during its own programmed movement. Firewall prevents reboot SPAM, Memory Stick adds one card to each hand, and Double Barrel Laser increases robot laser damage by one.
