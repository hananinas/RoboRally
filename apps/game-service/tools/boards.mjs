// The physical gameboards, each transcribed once in its own coordinates with
// (0, 0) at its top-left corner. The nineteen rulebook courses are assemblies
// of these fourteen pieces, so a board read correctly here is read correctly
// for every course that uses it — and read wrongly, it is wrong in all of them
// at once, which is far easier to notice than a one-off slip.
//
// Checkpoints are not here: the rules place those per course, not per board.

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

// Four express runs around the board, each passing straight through its
// junctions while a short feeder belt joins from the side.
const board5B = {
  width: 10,
  height: 10,
  rebootTiles: [[4, 3]],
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
  rebootTiles: [[0, 5]],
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

export const BOARDS = {
  'Start A': startA,
  '2B': board2B,
  '5B': board5B,
}
