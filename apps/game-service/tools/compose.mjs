// Assembles a course layout from placed gameboards. The result is one flat
// layout, the way a map is stored: the boards exist only here, in the writing
// of it.
import { BOARDS } from './boards.mjs'

// Every element list a board may carry, each holding things with an `at`.
const PLACED = ['walls', 'conveyors', 'pits', 'gears', 'startTiles',
  'pushPanels', 'boardLasers', 'energySpaces']

// "Board lasers that pass through a Checkpoint are active. All other Board
// Elements under a Checkpoint are not active" - the same holds for the reboot
// token. Walls are on a space's edges rather than the space, and the rules say
// to place the token so they stay visible, so they are not covered either.
const COVERABLE = ['conveyors', 'pits', 'gears', 'pushPanels', 'energySpaces']

const CLOCKWISE = ['NORTH', 'EAST', 'SOUTH', 'WEST']
const turnDirection = (direction, turns) => CLOCKWISE[(CLOCKWISE.indexOf(direction) + turns) % 4]

// A cell of a width x height board, after turning the board clockwise.
function turnCell([x, y], turns, width, height) {
  switch (turns) {
    case 1: return [height - 1 - y, x]
    case 2: return [width - 1 - x, height - 1 - y]
    case 3: return [y, width - 1 - x]
    default: return [x, y]
  }
}

function placeElement(element, turns, board, [dx, dy]) {
  const put = (at) => {
    const [x, y] = turnCell(at, turns, board.width, board.height)
    return [x + dx, y + dy]
  }
  if (Array.isArray(element)) return put(element)

  // Belt layouts and gear rotations are relative to the robot, so they turn
  // with the board and need no adjusting. Directions are absolute.
  const turned = { ...element, at: put(element.at) }
  if (turned.direction !== undefined) turned.direction = turnDirection(turned.direction, turns)
  if (turned.directions !== undefined) {
    turned.directions = turned.directions.map((d) => turnDirection(d, turns))
  }
  if (turned.entersFrom !== undefined) {
    turned.entersFrom = turned.entersFrom.map((d) => turnDirection(d, turns))
  }
  return turned
}

export function compose({ boards, checkpoints, rebootTiles }) {
  if (rebootTiles === undefined) throw new Error('A course places its own reboot tokens')
  const layout = { area: [], walls: [], checkpoints, rebootTiles }

  for (const [name, at, degrees = 0] of boards) {
    const board = BOARDS[name]
    if (board === undefined) throw new Error(`No such board: ${name}`)
    if (degrees % 90 !== 0) throw new Error(`${name} is turned by ${degrees}, not a quarter turn`)

    const turns = ((degrees / 90) % 4 + 4) % 4
    const width = turns % 2 === 0 ? board.width : board.height
    const height = turns % 2 === 0 ? board.height : board.width

    // One rectangle per board, which is what makes an L-shaped course just a
    // course whose boards do not line up.
    layout.area.push({ x: at[0], y: at[1], width, height })

    if (board.antenna !== undefined) {
      if (layout.antenna !== undefined) throw new Error('A course has one antenna')
      const [x, y] = placeElement([board.antenna.x, board.antenna.y], turns, board, at)
      layout.antenna = { x, y, angle: board.antenna.angle + turns * Math.PI / 2 }
    }

    for (const key of PLACED) {
      if (board[key] === undefined) continue
      layout[key] ??= []
      layout[key].push(...board[key].map((element) => placeElement(element, turns, board, at)))
    }
  }

  if (layout.antenna === undefined) throw new Error('A course needs a start board')

  const tokens = new Set([...checkpoints, ...rebootTiles].map(([x, y]) => `${x},${y}`))
  for (const key of COVERABLE) {
    if (layout[key] === undefined) continue
    layout[key] = layout[key].filter((element) => {
      const [x, y] = Array.isArray(element) ? element : element.at
      return !tokens.has(`${x},${y}`)
    })
  }

  return layout
}

// Readable JSON: a coordinate pair stays on one line, a long list does not.
export function formatLayout(value, indent = 1) {
  const pad = '  '.repeat(indent)
  const primitive = (v) => typeof v === 'number' || typeof v === 'string'

  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    if (value.every(primitive)) return `[${value.map((v) => JSON.stringify(v)).join(', ')}]`
    if (value.every((v) => Array.isArray(v) && v.every(primitive))) {
      return `[${value.map((v) => formatLayout(v, indent)).join(', ')}]`
    }
    return `[\n${value.map((v) => `${pad}  ${formatLayout(v, indent + 1)}`).join(',\n')}\n${pad}]`
  }

  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value)
    const inline = entries.map(([k, v]) => `${JSON.stringify(k)}: ${formatLayout(v, indent)}`).join(', ')
    if (!inline.includes('\n') && inline.length <= 110) return `{ ${inline} }`
    return `{\n${entries.map(([k, v]) => `${pad}  ${JSON.stringify(k)}: ${formatLayout(v, indent + 1)}`).join(',\n')}\n${pad}}`
  }

  return JSON.stringify(value)
}
