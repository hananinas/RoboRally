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
//
// A board's own orientation is arbitrary, since every course states the turn
// that brings it the right way up. The first five were written the way the
// course that needed them first happened to show them; 1B, 2A, 3B, 4B, 5A, 6A
// and 6B are written the way the board is printed, with its name upright.

// A placeholder. A push panel activates only on the registers printed on it,
// but those numbers are part of the rulebook's artwork and are illegible at
// every resolution the PDF holds. Every panel carries this until the real
// numbers are read off the physical boards:  grep REGISTERS_UNREAD
const REGISTERS_UNREAD = [1, 2, 3, 4, 5]

const CLOCKWISE = ['NORTH', 'EAST', 'SOUTH', 'WEST']
const left = (direction) => CLOCKWISE[(CLOCKWISE.indexOf(direction) + 3) % 4]

// Layout names say which side of the robot's travel a belt is entered from.
const side = (direction, from) => (from === left(direction) ? 'left' : 'right')

const straight = (at, direction, speed) => ({
  at, speed, layout: 'straight', direction,
})

// A belt that turns, entered from one side only.
const corner = (at, direction, from, speed) => ({
  at, speed, layout: `from-${side(direction, from)}`, direction,
})

// A belt that runs straight through a cell another belt joins from the side.
const junction = (at, direction, from, speed) => ({
  at, speed, layout: `straight-${side(direction, from)}`, direction,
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
  // An emitter stands in the space the beam crosses, on the wall behind it,
  // which for these two is the far end of the beam from the wall it stops at.
  boardLasers: [
    { at: [3, 2], direction: 'EAST', beams: 1 },
    { at: [7, 3], direction: 'SOUTH', beams: 1 },
    { at: [2, 6], direction: 'NORTH', beams: 1 },
    { at: [6, 7], direction: 'WEST', beams: 1 },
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
// panels. The express belt running west along row 7 ends at (2, 7): the
// checkpoint Chop Shop Challenge lays at (1, 7) covers bare floor, not a belt.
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
    { at: [5, 6], directions: ['SOUTH'] },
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

// Nothing but belts: two express runs across each corner and a single slow
// loop winding the length of the board and back.
const board5A = {
  width: 10,
  height: 10,
  energySpaces: [[4, 2], [6, 4], [3, 5], [5, 7]],
  conveyors: [
    ...run([[1, 0], [1, 1]], 'SOUTH', 2),
    corner([1, 2], 'WEST', 'NORTH', 2),
    straight([0, 2], 'WEST', 2),

    ...run([[9, 1], [8, 1]], 'WEST', 2),
    corner([7, 1], 'NORTH', 'EAST', 2),
    straight([7, 0], 'NORTH', 2),

    ...run([[0, 8], [1, 8]], 'EAST', 2),
    corner([2, 8], 'SOUTH', 'WEST', 2),
    straight([2, 9], 'SOUTH', 2),

    ...run([[8, 9], [8, 8]], 'NORTH', 2),
    corner([8, 7], 'EAST', 'SOUTH', 2),
    straight([9, 7], 'EAST', 2),

    // One closed loop, so it has no first cell; this starts at an arbitrary one.
    corner([3, 1], 'SOUTH', 'EAST', 1),
    straight([3, 2], 'SOUTH', 1),
    corner([3, 3], 'WEST', 'NORTH', 1),
    corner([2, 3], 'SOUTH', 'EAST', 1),
    corner([2, 4], 'WEST', 'NORTH', 1),
    corner([1, 4], 'SOUTH', 'EAST', 1),
    straight([1, 5], 'SOUTH', 1),
    corner([1, 6], 'EAST', 'NORTH', 1),
    ...run([[2, 6], [3, 6]], 'EAST', 1),
    corner([4, 6], 'SOUTH', 'WEST', 1),
    straight([4, 7], 'SOUTH', 1),
    corner([4, 8], 'EAST', 'NORTH', 1),
    straight([5, 8], 'EAST', 1),
    corner([6, 8], 'NORTH', 'WEST', 1),
    straight([6, 7], 'NORTH', 1),
    corner([6, 6], 'EAST', 'SOUTH', 1),
    corner([7, 6], 'NORTH', 'WEST', 1),
    corner([7, 5], 'EAST', 'SOUTH', 1),
    corner([8, 5], 'NORTH', 'WEST', 1),
    straight([8, 4], 'NORTH', 1),
    corner([8, 3], 'WEST', 'SOUTH', 1),
    ...run([[7, 3], [6, 3]], 'WEST', 1),
    corner([5, 3], 'NORTH', 'EAST', 1),
    straight([5, 2], 'NORTH', 1),
    corner([5, 1], 'WEST', 'SOUTH', 1),
    straight([4, 1], 'WEST', 1),
  ],
}

// An energy space in each corner and four more penned behind wall brackets in
// the middle, with a push panel in each of the long walls.
const board4B = {
  width: 10,
  height: 10,
  pits: [[0, 2], [9, 7]],
  energySpaces: [[0, 0], [9, 0], [3, 3], [6, 3], [3, 6], [6, 6], [0, 9], [9, 9]],
  walls: [
    { at: [1, 0], directions: ['SOUTH'] },
    { at: [2, 0], directions: ['SOUTH'] },
    { at: [3, 0], directions: ['SOUTH'] },
    { at: [3, 3], directions: ['NORTH', 'WEST'] },
    { at: [6, 3], directions: ['NORTH', 'EAST'] },
    { at: [3, 6], directions: ['SOUTH', 'WEST'] },
    { at: [6, 6], directions: ['EAST', 'SOUTH'] },
    { at: [6, 9], directions: ['NORTH'] },
    { at: [7, 9], directions: ['NORTH'] },
    { at: [8, 9], directions: ['NORTH'] },
  ],
  pushPanels: [
    { at: [2, 0], direction: 'NORTH', activeRegisters: REGISTERS_UNREAD },
    { at: [7, 9], direction: 'SOUTH', activeRegisters: REGISTERS_UNREAD },
  ],
  conveyors: [
    ...run([[2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1]], 'EAST', 2),
    junction([8, 1], 'NORTH', 'WEST', 2),
    straight([8, 0], 'NORTH', 2),

    ...run([[1, 4], [1, 5], [1, 6], [1, 7]], 'SOUTH', 2),
    junction([1, 8], 'SOUTH', 'EAST', 2),
    straight([1, 9], 'SOUTH', 2),

    ...run([[8, 5], [8, 4], [8, 3], [8, 2]], 'NORTH', 2),

    ...run([[6, 8], [5, 8], [4, 8], [3, 8], [2, 8]], 'WEST', 2),
  ],
}

// Four pits in the open middle, reached past belts that hook around each
// corner and run off the board rather than connecting to one another.
const board6A = {
  width: 10,
  height: 10,
  pits: [[4, 1], [8, 4], [1, 5], [5, 8]],
  energySpaces: [[5, 0], [0, 5], [8, 5], [2, 8], [7, 9]],
  conveyors: [
    straight([1, 0], 'SOUTH', 2),
    corner([1, 1], 'EAST', 'NORTH', 2),
    ...run([[2, 1], [3, 1]], 'EAST', 2),

    straight([9, 1], 'WEST', 2),
    corner([8, 1], 'SOUTH', 'EAST', 2),
    ...run([[8, 2], [8, 3]], 'SOUTH', 2),

    ...run([[3, 3], [2, 3], [1, 3]], 'WEST', 1),
    corner([0, 3], 'NORTH', 'EAST', 1),
    straight([0, 2], 'NORTH', 1),
    corner([0, 1], 'WEST', 'SOUTH', 1),

    ...run([[6, 3], [6, 2], [6, 1]], 'NORTH', 1),
    corner([6, 0], 'EAST', 'SOUTH', 1),
    straight([7, 0], 'EAST', 1),
    corner([8, 0], 'NORTH', 'WEST', 1),

    ...run([[3, 6], [3, 7], [3, 8]], 'SOUTH', 1),
    corner([3, 9], 'WEST', 'NORTH', 1),
    straight([2, 9], 'WEST', 1),
    corner([1, 9], 'SOUTH', 'EAST', 1),

    ...run([[6, 6], [7, 6], [8, 6]], 'EAST', 1),
    corner([9, 6], 'SOUTH', 'WEST', 1),
    straight([9, 7], 'SOUTH', 1),
    corner([9, 8], 'EAST', 'NORTH', 1),

    straight([0, 8], 'EAST', 2),
    corner([1, 8], 'NORTH', 'WEST', 2),
    ...run([[1, 7], [1, 6]], 'NORTH', 2),

    straight([8, 9], 'NORTH', 2),
    corner([8, 8], 'WEST', 'SOUTH', 2),
    ...run([[7, 8], [6, 8]], 'WEST', 2),
  ],
}

// Four closed express rings, each circling an energy space, with a laser
// crossing the gap between every neighbouring pair.
const board6B = {
  width: 10,
  height: 10,
  energySpaces: [[2, 2], [7, 2], [4, 4], [5, 5], [2, 7], [7, 7]],
  walls: [
    { at: [4, 0], directions: ['WEST'] },
    { at: [5, 0], directions: ['EAST'] },
    { at: [0, 4], directions: ['NORTH'] },
    { at: [4, 4], directions: ['SOUTH'] },
    { at: [5, 4], directions: ['WEST'] },
    { at: [9, 4], directions: ['NORTH'] },
    { at: [0, 5], directions: ['SOUTH'] },
    { at: [4, 5], directions: ['EAST'] },
    { at: [5, 5], directions: ['NORTH'] },
    { at: [9, 5], directions: ['SOUTH'] },
    { at: [4, 9], directions: ['WEST'] },
    { at: [5, 9], directions: ['EAST'] },
  ],
  boardLasers: [
    { at: [5, 0], direction: 'WEST', beams: 1 },
    { at: [0, 4], direction: 'SOUTH', beams: 1 },
    { at: [9, 5], direction: 'NORTH', beams: 1 },
    { at: [4, 9], direction: 'EAST', beams: 1 },
  ],
  conveyors: [
    corner([1, 1], 'EAST', 'SOUTH', 2),
    straight([2, 1], 'EAST', 2),
    corner([3, 1], 'SOUTH', 'WEST', 2),
    straight([3, 2], 'SOUTH', 2),
    corner([3, 3], 'WEST', 'NORTH', 2),
    straight([2, 3], 'WEST', 2),
    corner([1, 3], 'NORTH', 'EAST', 2),
    straight([1, 2], 'NORTH', 2),

    corner([6, 1], 'EAST', 'SOUTH', 2),
    straight([7, 1], 'EAST', 2),
    corner([8, 1], 'SOUTH', 'WEST', 2),
    straight([8, 2], 'SOUTH', 2),
    corner([8, 3], 'WEST', 'NORTH', 2),
    straight([7, 3], 'WEST', 2),
    corner([6, 3], 'NORTH', 'EAST', 2),
    straight([6, 2], 'NORTH', 2),

    corner([1, 6], 'EAST', 'SOUTH', 2),
    straight([2, 6], 'EAST', 2),
    corner([3, 6], 'SOUTH', 'WEST', 2),
    straight([3, 7], 'SOUTH', 2),
    corner([3, 8], 'WEST', 'NORTH', 2),
    straight([2, 8], 'WEST', 2),
    corner([1, 8], 'NORTH', 'EAST', 2),
    straight([1, 7], 'NORTH', 2),

    corner([6, 6], 'EAST', 'SOUTH', 2),
    straight([7, 6], 'EAST', 2),
    corner([8, 6], 'SOUTH', 'WEST', 2),
    straight([8, 7], 'SOUTH', 2),
    corner([8, 8], 'WEST', 'NORTH', 2),
    straight([7, 8], 'WEST', 2),
    corner([6, 8], 'NORTH', 'EAST', 2),
    straight([6, 7], 'NORTH', 2),
  ],
}

// The push panel board: twelve of them, and ten pits to be shoved into. The
// belts only hook around the corners, so the middle is walked.
const board2A = {
  width: 10,
  height: 10,
  pits: [[7, 1], [1, 2], [3, 2], [5, 3], [7, 3], [2, 6], [4, 6], [6, 7], [8, 7], [2, 8]],
  energySpaces: [[6, 2], [2, 3], [2, 5], [6, 5], [7, 6], [3, 7]],
  walls: [
    { at: [1, 1], directions: ['NORTH'] },
    { at: [3, 1], directions: ['SOUTH'] },
    { at: [8, 1], directions: ['EAST'] },
    { at: [2, 2], directions: ['WEST'] },
    { at: [7, 2], directions: ['NORTH'] },
    { at: [4, 3], directions: ['WEST'] },
    { at: [8, 3], directions: ['WEST'] },
    { at: [5, 4], directions: ['EAST'] },
    { at: [3, 5], directions: ['EAST'] },
    { at: [5, 5], directions: ['WEST'] },
    { at: [1, 6], directions: ['EAST'] },
    { at: [5, 6], directions: ['EAST'] },
    { at: [2, 7], directions: ['SOUTH'] },
    { at: [7, 7], directions: ['EAST'] },
    { at: [1, 8], directions: ['WEST'] },
    { at: [6, 8], directions: ['NORTH'] },
    { at: [8, 8], directions: ['SOUTH'] },
  ],
  pushPanels: [
    { at: [1, 1], direction: 'SOUTH', activeRegisters: REGISTERS_UNREAD },
    { at: [8, 1], direction: 'WEST', activeRegisters: REGISTERS_UNREAD },
    { at: [2, 2], direction: 'EAST', activeRegisters: REGISTERS_UNREAD },
    { at: [7, 2], direction: 'SOUTH', activeRegisters: REGISTERS_UNREAD },
    { at: [4, 3], direction: 'EAST', activeRegisters: REGISTERS_UNREAD },
    { at: [3, 5], direction: 'WEST', activeRegisters: REGISTERS_UNREAD },
    { at: [5, 5], direction: 'EAST', activeRegisters: REGISTERS_UNREAD },
    { at: [5, 6], direction: 'WEST', activeRegisters: REGISTERS_UNREAD },
    { at: [2, 7], direction: 'NORTH', activeRegisters: REGISTERS_UNREAD },
    { at: [7, 7], direction: 'WEST', activeRegisters: REGISTERS_UNREAD },
    { at: [1, 8], direction: 'EAST', activeRegisters: REGISTERS_UNREAD },
    { at: [8, 8], direction: 'NORTH', activeRegisters: REGISTERS_UNREAD },
  ],
  conveyors: [
    straight([5, 1], 'WEST', 1),
    corner([4, 1], 'NORTH', 'EAST', 1),
    corner([4, 0], 'WEST', 'SOUTH', 1),
    ...run([[3, 0], [2, 0], [1, 0]], 'WEST', 1),

    straight([1, 4], 'SOUTH', 1),
    corner([1, 5], 'WEST', 'NORTH', 1),
    corner([0, 5], 'SOUTH', 'EAST', 1),
    ...run([[0, 6], [0, 7]], 'SOUTH', 1),

    straight([8, 5], 'NORTH', 1),
    corner([8, 4], 'EAST', 'SOUTH', 1),
    corner([9, 4], 'NORTH', 'WEST', 1),
    ...run([[9, 3], [9, 2], [9, 1]], 'NORTH', 1),

    straight([4, 8], 'EAST', 1),
    corner([5, 8], 'SOUTH', 'WEST', 1),
    corner([5, 9], 'EAST', 'NORTH', 1),
    ...run([[6, 9], [7, 9], [8, 9]], 'EAST', 1),
  ],
}

// One long express spiral wound around the whole board, with a pair of
// two-beam lasers covering the ways in.
const board1B = {
  width: 10,
  height: 10,
  pits: [[2, 3], [9, 7]],
  energySpaces: [[4, 2], [0, 3], [9, 4], [3, 5], [7, 7], [4, 9]],
  gears: [
    { at: [3, 8], rotation: 'COUNTERCLOCKWISE' },
  ],
  walls: [
    { at: [3, 0], directions: ['WEST'] },
    { at: [4, 0], directions: ['SOUTH'] },
    { at: [5, 0], directions: ['EAST'] },
    { at: [8, 2], directions: ['NORTH'] },
    { at: [0, 3], directions: ['NORTH'] },
    { at: [8, 3], directions: ['SOUTH'] },
    { at: [0, 7], directions: ['WEST'] },
    { at: [5, 7], directions: ['EAST'] },
    { at: [7, 8], directions: ['SOUTH'] },
  ],
  boardLasers: [
    { at: [5, 0], direction: 'WEST', beams: 2 },
    { at: [8, 3], direction: 'NORTH', beams: 2 },
    { at: [0, 7], direction: 'EAST', beams: 1 },
  ],
  conveyors: [
    straight([9, 1], 'WEST', 1),
    corner([8, 1], 'NORTH', 'EAST', 1),
    straight([8, 0], 'NORTH', 1),

    straight([3, 2], 'WEST', 1),

    straight([5, 2], 'EAST', 1),

    straight([0, 8], 'EAST', 1),
    corner([1, 8], 'SOUTH', 'WEST', 1),
    straight([1, 9], 'SOUTH', 1),

    ...run([[8, 9], [8, 8], [8, 7]], 'NORTH', 2),
    corner([8, 6], 'WEST', 'SOUTH', 2),
    straight([7, 6], 'WEST', 2),
    corner([6, 6], 'SOUTH', 'EAST', 2),
    straight([6, 7], 'SOUTH', 2),
    corner([6, 8], 'WEST', 'NORTH', 2),
    straight([5, 8], 'WEST', 2),
    corner([4, 8], 'NORTH', 'EAST', 2),
    ...run([[4, 7], [4, 6]], 'NORTH', 2),
    corner([4, 5], 'EAST', 'SOUTH', 2),
    ...run([[5, 5], [6, 5], [7, 5]], 'EAST', 2),
    corner([8, 5], 'NORTH', 'WEST', 2),
    corner([8, 4], 'WEST', 'SOUTH', 2),
    ...run([[7, 4], [6, 4], [5, 4], [4, 4], [3, 4]], 'WEST', 2),
    corner([2, 4], 'SOUTH', 'EAST', 2),
    ...run([[2, 5], [2, 6]], 'SOUTH', 2),
    corner([2, 7], 'WEST', 'NORTH', 2),
    corner([1, 7], 'NORTH', 'EAST', 2),
    ...run([[1, 6], [1, 5], [1, 4], [1, 3], [1, 2]], 'NORTH', 2),
    corner([1, 1], 'EAST', 'SOUTH', 2),
    ...run([[2, 1], [3, 1], [4, 1], [5, 1], [6, 1]], 'EAST', 2),
    corner([7, 1], 'SOUTH', 'WEST', 2),
    straight([7, 2], 'SOUTH', 2),
    corner([7, 3], 'WEST', 'NORTH', 2),
    ...run([[6, 3], [5, 3], [4, 3], [3, 3]], 'WEST', 2),
  ],
}

// Four gears strung along a slow belt that circles the whole board, and the
// only three-beam laser in the box.
const board3B = {
  width: 10,
  height: 10,
  pits: [[5, 4], [2, 7], [4, 8]],
  energySpaces: [[2, 0], [5, 3], [8, 4], [6, 7], [0, 9]],
  gears: [
    { at: [1, 1], rotation: 'CLOCKWISE' },
    { at: [2, 4], rotation: 'COUNTERCLOCKWISE' },
    { at: [5, 7], rotation: 'COUNTERCLOCKWISE' },
    { at: [7, 7], rotation: 'CLOCKWISE' },
  ],
  walls: [
    { at: [2, 1], directions: ['NORTH'] },
    { at: [2, 2], directions: ['SOUTH'] },
    { at: [1, 3], directions: ['NORTH'] },
    { at: [8, 3], directions: ['EAST', 'WEST'] },
    { at: [1, 5], directions: ['SOUTH'] },
    { at: [6, 8], directions: ['WEST'] },
    { at: [8, 8], directions: ['EAST'] },
  ],
  boardLasers: [
    { at: [2, 1], direction: 'SOUTH', beams: 1 },
    { at: [2, 2], direction: 'NORTH', beams: 1 },
    { at: [1, 3], direction: 'SOUTH', beams: 1 },
    { at: [8, 3], direction: 'EAST', beams: 3 },
    { at: [1, 5], direction: 'NORTH', beams: 1 },
    { at: [6, 8], direction: 'EAST', beams: 1 },
    { at: [8, 8], direction: 'WEST', beams: 1 },
  ],
  conveyors: [
    ...run([[4, 1], [5, 1], [6, 1], [7, 1]], 'EAST', 2),
    corner([8, 1], 'SOUTH', 'WEST', 2),

    ...run([[6, 5], [7, 5]], 'EAST', 2),
    corner([8, 5], 'NORTH', 'WEST', 2),

    ...run([[1, 6], [1, 7]], 'SOUTH', 1),
    corner([1, 8], 'EAST', 'NORTH', 1),
    straight([2, 8], 'EAST', 1),
    corner([3, 8], 'NORTH', 'WEST', 1),
    ...run([[3, 7], [3, 6], [3, 5], [3, 4], [3, 3], [3, 2], [3, 1]], 'NORTH', 1),
    corner([3, 0], 'EAST', 'SOUTH', 1),
    ...run([[4, 0], [5, 0], [6, 0], [7, 0], [8, 0]], 'EAST', 1),
    corner([9, 0], 'SOUTH', 'WEST', 1),
    ...run([[9, 1], [9, 2], [9, 3], [9, 4], [9, 5]], 'SOUTH', 1),
    corner([9, 6], 'WEST', 'NORTH', 1),
    ...run([[8, 6], [7, 6], [6, 6], [5, 6]], 'WEST', 1),
    corner([4, 6], 'NORTH', 'EAST', 1),
    ...run([[4, 5], [4, 4], [4, 3]], 'NORTH', 1),
    corner([4, 2], 'EAST', 'SOUTH', 1),
    ...run([[5, 2], [6, 2]], 'EAST', 1),
    corner([7, 2], 'SOUTH', 'WEST', 1),
    straight([7, 3], 'SOUTH', 1),
    corner([7, 4], 'WEST', 'NORTH', 1),
    straight([6, 4], 'WEST', 1),
  ],
}

export const BOARDS = {
  'Start A': startA,
  'Start B': startB,
  '1A': board1A,
  '1B': board1B,
  '2A': board2A,
  '2B': board2B,
  '3A': board3A,
  '3B': board3B,
  '4A': board4A,
  '4B': board4B,
  '5A': board5A,
  '5B': board5B,
  '6A': board6A,
  '6B': board6B,
}
