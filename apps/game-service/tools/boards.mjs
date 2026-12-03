// The physical gameboards, each transcribed once in its own coordinates with
// (0, 0) at its top-left corner. The nineteen rulebook courses are assemblies
// of these fourteen pieces, so a board read correctly here is read correctly
// for every course that uses it — and read wrongly, it is wrong in all of them
// at once, which is far easier to notice than a one-off slip.
//
// Only what is printed on the cardboard belongs here. Checkpoints and reboot
// tokens are laid on top of it, and each course lays them somewhere different -
// Dodge This and Extra Crispy share a board and put its reboot token in
// different places - so they live with the courses.

// A placeholder. A push panel activates only on the registers printed on it,
// but those numbers are part of the rulebook's artwork and are illegible at
// every resolution the PDF holds. Every panel carries this until the real
// numbers are read off the physical boards:  grep REGISTERS_UNREAD
const REGISTERS_UNREAD = [1, 2, 3, 4, 5]

const CLOCKWISE = ['NORTH', 'EAST', 'SOUTH', 'WEST']
const left = (direction) => CLOCKWISE[(CLOCKWISE.indexOf(direction) + 3) % 4]

// Sprite names say which side of the robot's travel a belt is entered from.
const side = (direction, from) => (from === left(direction) ? 'left' : 'right')

const straight = (at, direction, speed) => ({
  at, sprite: `conveyor-${speed}-straight`, speed, direction,
})

// A belt that turns, entered from one side only.
const corner = (at, direction, from, speed) => ({
  at, sprite: `conveyor-${speed}-from-${side(direction, from)}`, speed, direction,
})

// A belt that runs straight through a cell another belt joins from the side.
const junction = (at, direction, from, speed) => ({
  at,
  sprite: `conveyor-${speed}-straight-${side(direction, from)}`,
  speed,
  direction,
  entersFrom: [from],
})

// Cells of a single belt run, listed in travel order. A cell given a side is a
// junction; the rest run straight.
function run(cells, direction, speed) {
  return cells.map(([x, y, from]) =>
    from === undefined
      ? straight([x, y], direction, speed)
      : junction([x, y], direction, from, speed))
}

const startA = {
  width: 3,
  height: 10,
  antenna: { x: 0, y: 4, angle: Math.PI / 2 },
  startTiles: [[1, 1], [0, 3], [1, 4], [1, 5], [0, 6], [1, 8]],
  walls: [
    { at: [1, 2], directions: ['NORTH'] },
    { at: [1, 8], directions: ['NORTH'] },
    { at: [2, 4], directions: ['EAST'] },
    { at: [2, 5], directions: ['EAST'] },
  ],
  conveyors: [
    straight([2, 0], 'EAST', 1),
    straight([2, 9], 'EAST', 1),
  ],
}

// Walled along most of its edge, so robots leave through the four gaps at rows
// 1, 3, 6 and 8 rather than anywhere they please.
const startB = {
  width: 3,
  height: 10,
  antenna: { x: 0, y: 4, angle: Math.PI / 2 },
  startTiles: [[1, 0], [0, 2], [1, 4], [1, 5], [0, 7], [1, 9]],
  walls: [
    { at: [1, 1], directions: ['NORTH'] },
    { at: [1, 8], directions: ['SOUTH'] },
    { at: [2, 0], directions: ['EAST'] },
    { at: [2, 2], directions: ['EAST', 'SOUTH'] },
    { at: [2, 4], directions: ['EAST'] },
    { at: [2, 5], directions: ['EAST'] },
    { at: [2, 7], directions: ['NORTH', 'EAST'] },
    { at: [2, 9], directions: ['EAST'] },
  ],
}

// Four express runs around the board, each passing straight through its
// junctions while a short feeder belt joins from the side.
const board5B = {
  width: 10,
  height: 10,
  walls: [
    { at: [3, 4], directions: ['SOUTH'] },
    { at: [3, 3], directions: ['NORTH'] },
    { at: [5, 3], directions: ['WEST'] },
    { at: [6, 3], directions: ['EAST'] },
    { at: [4, 6], directions: ['EAST'] },
    { at: [3, 6], directions: ['WEST'] },
    { at: [6, 5], directions: ['NORTH'] },
    { at: [6, 6], directions: ['SOUTH'] },
  ],
  boardLasers: [
    { at: [3, 4], direction: 'NORTH', beams: 1 },
    { at: [5, 3], direction: 'EAST', beams: 1 },
    { at: [4, 6], direction: 'WEST', beams: 1 },
    { at: [6, 5], direction: 'SOUTH', beams: 1 },
  ],
  energySpaces: [[2, 2], [9, 0], [5, 4], [4, 5], [0, 9], [7, 7]],
  conveyors: [
    ...run([[1, 0], [1, 1, 'EAST'], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7, 'WEST']], 'SOUTH', 2),
    ...run([[0, 8], [1, 8, 'NORTH'], [2, 8], [3, 8], [4, 8], [5, 8], [6, 8], [7, 8, 'SOUTH']], 'EAST', 2),
    ...run([[8, 9], [8, 8, 'WEST'], [8, 7], [8, 6], [8, 5], [8, 4], [8, 3], [8, 2, 'EAST']], 'NORTH', 2),
    ...run([[9, 1], [8, 1, 'SOUTH'], [7, 1], [6, 1], [5, 1], [4, 1], [3, 1], [2, 1, 'NORTH']], 'WEST', 2),
    straight([2, 0], 'SOUTH', 2),
    straight([0, 7], 'EAST', 2),
    straight([9, 2], 'WEST', 2),
    straight([7, 9], 'NORTH', 2),
  ],
}

// A closed express ring in the middle, four single-beam lasers crossing the
// open ground around it, and a belt into and out of each corner.
const board2B = {
  width: 10,
  height: 10,
  pits: [[4, 1], [8, 4], [1, 5], [5, 8]],
  gears: [{ at: [4, 5], rotation: 'CLOCKWISE' }],
  energySpaces: [[0, 0], [1, 4], [5, 5], [8, 5], [9, 9]],
  walls: [
    { at: [2, 2], directions: ['NORTH', 'EAST'] },
    { at: [7, 2], directions: ['EAST'] },
    { at: [7, 3], directions: ['NORTH'] },
    { at: [2, 6], directions: ['SOUTH'] },
    { at: [2, 7], directions: ['WEST'] },
    { at: [6, 7], directions: ['EAST'] },
    { at: [7, 7], directions: ['SOUTH'] },
  ],
  boardLasers: [
    { at: [2, 2], direction: 'EAST', beams: 1 },
    { at: [7, 3], direction: 'SOUTH', beams: 1 },
    { at: [2, 6], direction: 'NORTH', beams: 1 },
    { at: [2, 7], direction: 'EAST', beams: 1 },
  ],
  conveyors: [
    straight([1, 0], 'SOUTH', 2),
    straight([0, 1], 'WEST', 1),
    straight([8, 0], 'NORTH', 1),
    straight([9, 1], 'WEST', 2),
    straight([0, 8], 'EAST', 2),
    straight([1, 9], 'NORTH', 1),
    straight([9, 8], 'EAST', 1),
    straight([8, 9], 'NORTH', 2),

    corner([3, 3], 'EAST', 'SOUTH', 2),
    ...run([[4, 3], [5, 3]], 'EAST', 2),
    corner([6, 3], 'SOUTH', 'WEST', 2),
    ...run([[6, 4], [6, 5]], 'SOUTH', 2),
    corner([6, 6], 'WEST', 'NORTH', 2),
    ...run([[5, 6], [4, 6]], 'WEST', 2),
    corner([3, 6], 'NORTH', 'EAST', 2),
    ...run([[3, 5], [3, 4]], 'NORTH', 2),
  ],
}

// Two long belts winding past five gears, and the first board to carry push
// panels. The express belt running west along row 7 may continue under the
// checkpoint Chop Shop Challenge puts at local (1, 7); Undertow should say.
const board3A = {
  width: 10,
  height: 10,
  pits: [[2, 1], [6, 8]],
  energySpaces: [[3, 1], [4, 4], [9, 2], [1, 6], [7, 8]],
  gears: [
    { at: [0, 2], rotation: 'COUNTERCLOCKWISE' },
    { at: [7, 0], rotation: 'COUNTERCLOCKWISE' },
    { at: [8, 4], rotation: 'CLOCKWISE' },
    { at: [0, 7], rotation: 'CLOCKWISE' },
    { at: [8, 8], rotation: 'COUNTERCLOCKWISE' },
  ],
  walls: [
    { at: [4, 0], directions: ['NORTH'] },
    { at: [4, 1], directions: ['SOUTH'] },
    { at: [1, 4], directions: ['NORTH'] },
    { at: [2, 4], directions: ['EAST'] },
    { at: [6, 4], directions: ['WEST'] },
    { at: [1, 5], directions: ['SOUTH'] },
    { at: [7, 6], directions: ['WEST'] },
    { at: [9, 6], directions: ['EAST'] },
    { at: [4, 7], directions: ['NORTH'] },
    { at: [4, 9], directions: ['SOUTH'] },
    { at: [7, 9], directions: ['NORTH'] },
  ],
  boardLasers: [
    { at: [4, 0], direction: 'SOUTH', beams: 1 },
    { at: [4, 1], direction: 'NORTH', beams: 1 },
    { at: [1, 4], direction: 'SOUTH', beams: 2 },
    { at: [1, 5], direction: 'NORTH', beams: 2 },
    { at: [7, 6], direction: 'EAST', beams: 1 },
    { at: [9, 6], direction: 'WEST', beams: 1 },
    { at: [4, 7], direction: 'SOUTH', beams: 1 },
    { at: [4, 9], direction: 'NORTH', beams: 1 },
  ],
  pushPanels: [
    { at: [2, 4], direction: 'WEST', activeRegisters: REGISTERS_UNREAD },
    { at: [6, 4], direction: 'EAST', activeRegisters: REGISTERS_UNREAD },
  ],
  conveyors: [
    ...run([[7, 2], [6, 2], [5, 2], [4, 2]], 'WEST', 2),
    corner([3, 2], 'SOUTH', 'EAST', 2),
    ...run([[3, 3], [3, 4], [3, 5], [3, 6]], 'SOUTH', 2),
    corner([3, 7], 'WEST', 'NORTH', 2),
    straight([2, 7], 'WEST', 2),

    ...run([[3, 8], [4, 8]], 'EAST', 1),
    corner([5, 8], 'NORTH', 'WEST', 1),
    ...run([[5, 7], [5, 6], [5, 5], [5, 4]], 'NORTH', 1),
    corner([5, 3], 'EAST', 'SOUTH', 1),
    ...run([[6, 3], [7, 3]], 'EAST', 1),
    corner([8, 3], 'NORTH', 'WEST', 1),
    ...run([[8, 2], [8, 1]], 'NORTH', 1),
  ],
}

// Six gears in the middle and short belts around the rim that carry a robot a
// space or two and abandon it - hence the course named after it.
const board1A = {
  width: 10,
  height: 10,
  pits: [[3, 2], [6, 2], [3, 7], [6, 7]],
  energySpaces: [[2, 2], [7, 2], [4, 4], [5, 5], [2, 7], [7, 7]],
  gears: [
    { at: [2, 4], rotation: 'COUNTERCLOCKWISE' },
    { at: [5, 4], rotation: 'COUNTERCLOCKWISE' },
    { at: [7, 4], rotation: 'CLOCKWISE' },
    { at: [2, 5], rotation: 'CLOCKWISE' },
    { at: [4, 5], rotation: 'CLOCKWISE' },
    { at: [7, 5], rotation: 'COUNTERCLOCKWISE' },
  ],
  walls: [
    { at: [3, 3], directions: ['WEST'] },
    { at: [6, 3], directions: ['EAST'] },
    { at: [3, 6], directions: ['WEST'] },
    { at: [6, 6], directions: ['EAST'] },
    { at: [1, 5], directions: ['WEST'] },
    { at: [8, 4], directions: ['EAST'] },
  ],
  boardLasers: [
    { at: [6, 3], direction: 'WEST', beams: 1 },
    { at: [3, 6], direction: 'EAST', beams: 1 },
  ],
  // Lost Bearings hides both of these under its checkpoints 1 and 2; they are
  // only visible in Undertow, which lays this board a quarter turn over.
  pushPanels: [
    { at: [1, 5], direction: 'EAST', activeRegisters: REGISTERS_UNREAD },
    { at: [8, 4], direction: 'WEST', activeRegisters: REGISTERS_UNREAD },
  ],
  conveyors: [
    straight([1, 0], 'SOUTH', 1),
    corner([1, 1], 'WEST', 'NORTH', 1),
    straight([0, 1], 'WEST', 1),

    straight([9, 1], 'WEST', 1),
    corner([8, 1], 'NORTH', 'EAST', 1),
    straight([8, 0], 'NORTH', 1),

    // Two short runs in the same row, carrying robots apart rather than together.
    ...run([[4, 1], [3, 1]], 'WEST', 1),
    ...run([[5, 1], [6, 1]], 'EAST', 1),

    straight([0, 8], 'EAST', 1),
    corner([1, 8], 'SOUTH', 'WEST', 1),
    straight([1, 9], 'SOUTH', 1),

    straight([8, 9], 'NORTH', 1),
    corner([8, 8], 'EAST', 'SOUTH', 1),
    straight([9, 8], 'EAST', 1),

    straight([2, 3], 'SOUTH', 2),
    straight([7, 3], 'SOUTH', 2),
    straight([2, 6], 'NORTH', 2),
    straight([7, 6], 'NORTH', 2),
  ],
}

// Built around a half turn: four belt runs that each tip into a pit, and six
// laser beams fired from walls at both ends at once.
const board4A = {
  width: 10,
  height: 10,
  pits: [[2, 3], [3, 3], [6, 3], [7, 3], [2, 6], [3, 6], [6, 6], [7, 6]],
  gears: [
    { at: [5, 3], rotation: 'COUNTERCLOCKWISE' },
    { at: [4, 6], rotation: 'CLOCKWISE' },
  ],
  energySpaces: [[4, 1], [0, 4], [5, 5], [4, 9], [9, 9]],
  walls: [
    { at: [3, 0], directions: ['EAST'] },
    { at: [5, 0], directions: ['EAST'] },
    { at: [0, 1], directions: ['NORTH'] },
    { at: [2, 2], directions: ['WEST'] },
    { at: [7, 2], directions: ['EAST'] },
    { at: [0, 3], directions: ['SOUTH'] },
    { at: [4, 3], directions: ['NORTH'] },
    { at: [3, 4], directions: ['NORTH'] },
    { at: [6, 4], directions: ['NORTH'] },
    { at: [3, 5], directions: ['SOUTH'] },
    { at: [6, 5], directions: ['SOUTH'] },
    { at: [9, 6], directions: ['NORTH'] },
    { at: [2, 7], directions: ['WEST'] },
    { at: [7, 7], directions: ['EAST'] },
    { at: [9, 8], directions: ['SOUTH'] },
    { at: [4, 9], directions: ['WEST'] },
    { at: [5, 9], directions: ['EAST'] },
  ],
  // Each beam has an emitter at both ends, facing one another.
  boardLasers: [
    { at: [0, 1], direction: 'SOUTH', beams: 1 },
    { at: [0, 3], direction: 'NORTH', beams: 1 },
    { at: [2, 2], direction: 'EAST', beams: 1 },
    { at: [7, 2], direction: 'WEST', beams: 1 },
    { at: [3, 4], direction: 'SOUTH', beams: 1 },
    { at: [3, 5], direction: 'NORTH', beams: 1 },
    { at: [6, 4], direction: 'SOUTH', beams: 1 },
    { at: [6, 5], direction: 'NORTH', beams: 1 },
    { at: [2, 7], direction: 'EAST', beams: 1 },
    { at: [7, 7], direction: 'WEST', beams: 1 },
    { at: [9, 6], direction: 'SOUTH', beams: 1 },
    { at: [9, 8], direction: 'NORTH', beams: 1 },
  ],
  conveyors: [
    ...run([[1, 1], [2, 1]], 'EAST', 2),
    corner([3, 1], 'SOUTH', 'WEST', 2),
    straight([3, 2], 'SOUTH', 2),

    ...run([[9, 1], [8, 1], [7, 1]], 'WEST', 2),
    corner([6, 1], 'SOUTH', 'EAST', 2),
    straight([6, 2], 'SOUTH', 2),

    ...run([[0, 8], [1, 8], [2, 8]], 'EAST', 2),
    corner([3, 8], 'NORTH', 'WEST', 2),
    straight([3, 7], 'NORTH', 2),

    ...run([[8, 8], [7, 8]], 'WEST', 2),
    corner([6, 8], 'NORTH', 'EAST', 2),
    straight([6, 7], 'NORTH', 2),

    straight([1, 5], 'SOUTH', 1),
    corner([1, 6], 'EAST', 'NORTH', 1),
    straight([8, 4], 'NORTH', 1),
    corner([8, 3], 'WEST', 'SOUTH', 1),
  ],
}

export const BOARDS = {
  'Start A': startA,
  'Start B': startB,
  '1A': board1A,
  '2B': board2B,
  '3A': board3A,
  '4A': board4A,
  '5B': board5B,
}
