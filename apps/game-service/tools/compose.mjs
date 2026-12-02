// Assembles a course layout from placed gameboards. The result is one flat
// layout, the way a map is stored: the boards exist only here, in the writing
// of it.
import { BOARDS } from './boards.mjs'

// Every element list a board may carry, each a list of things with an `at`.
const PLACED = ['walls', 'conveyors', 'pits', 'gears', 'startTiles', 'rebootTiles',
  'pushPanels', 'boardLasers', 'energySpaces']

const shift = ([x, y], [dx, dy]) => [x + dx, y + dy]

function shiftElement(element, offset) {
  if (Array.isArray(element)) return shift(element, offset)
  return { ...element, at: shift(element.at, offset) }
}

export function compose({ boards, checkpoints }) {
  const layout = { area: [], walls: [], checkpoints }

  for (const [name, at] of boards) {
    const board = BOARDS[name]
    if (board === undefined) throw new Error(`No such board: ${name}`)

    // One rectangle per board, which is what makes an L-shaped course just a
    // course whose boards do not line up.
    layout.area.push({ x: at[0], y: at[1], width: board.width, height: board.height })

    if (board.antenna !== undefined) {
      if (layout.antenna !== undefined) throw new Error('A course has one antenna')
      layout.antenna = { ...board.antenna, x: board.antenna.x + at[0], y: board.antenna.y + at[1] }
    }

    for (const key of PLACED) {
      if (board[key] === undefined) continue
      layout[key] ??= []
      layout[key].push(...board[key].map((element) => shiftElement(element, at)))
    }
  }

  if (layout.antenna === undefined) throw new Error('A course needs a start board')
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
