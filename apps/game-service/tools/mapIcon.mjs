// Draws a map's picker icon from its own layout, so the two cannot disagree and
// every course is drawn the same way:
//
//   node tools/mapIcon.mjs path/to/layout.json
//
// An icon is stored beside the layout it was drawn from, so changing anything
// here means redrawing every map and shipping them as an UPDATE. A layout is
// immutable, an icon is not.
//
// It draws what the board draws, in the board's colours, plus the start tiles:
// where a course seats its players is a question the picker has to answer and
// the board does not.
import { readFileSync } from 'node:fs'

// The board's own colours, read from the one file that holds them.
const PALETTE = Object.fromEntries(
  [...readFileSync(new URL('../../../packages/theme/map-palette.css', import.meta.url), 'utf8')
    .matchAll(/--map-([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]),
)

const colour = (name) => {
  const value = PALETTE[name]
  if (value === undefined) throw new Error(`map-palette.css has no --map-${name}`)
  return value
}

const FLOOR = colour('floor')
const PIT = colour('pit')
const EXPRESS = colour('express')
const SLOW = colour('belt')
const WALL = colour('wall')
const CHECKPOINT = colour('checkpoint')
const CHECKPOINT_NUMBER = colour('checkpoint-number')
const REBOOT = colour('reboot')
const GEAR = colour('gear')
const ANTENNA = colour('antenna')
const START = colour('start')
const BELT_TRACK = colour('belt-track')
const GEAR_CLOCKWISE = colour('gear-right')
const GEAR_COUNTERCLOCKWISE = colour('gear-left')
const ENERGY = colour('energy')
const LASER = colour('laser')

// Near cell-sized: in the picker a cell is only a handful of pixels across.
const BELT_INSET = 0.06
const START_INSET = 0.12
// Smaller than a start tile, so the two squares are told apart by size as well
// as colour at the handful of pixels a cell gets in the picker.
const ENERGY_INSET = 0.3
const WALL_THICKNESS = 0.26

const rect = (x, y, width, height, fill) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`

const square = ([x, y], inset, fill) =>
  rect(x + inset, y + inset, 1 - inset * 2, 1 - inset * 2, fill)

const dot = ([x, y], radius, fill) =>
  `<circle cx="${x + 0.5}" cy="${y + 0.5}" r="${radius}" fill="${fill}"/>`

// A generic family, because the icon renders inside an <img> where neither the
// page's fonts nor its stylesheet reach.
const numeral = ([x, y], text) =>
  `<text x="${x + 0.5}" y="${y + 0.5}" fill="${CHECKPOINT_NUMBER}" font-family="sans-serif"`
  + ` font-size="0.74" font-weight="700" text-anchor="middle"`
  + ` dominant-baseline="central">${text}</text>`

const VECTOR = { NORTH: [0, -1], SOUTH: [0, 1], EAST: [1, 0], WEST: [-1, 0] }
const OPPOSITE = { NORTH: 'SOUTH', SOUTH: 'NORTH', EAST: 'WEST', WEST: 'EAST' }

function arrowhead(cx, cy, [dx, dy], ahead, behind, halfWidth, fill) {
  const point = (along, across) =>
    `${cx + dx * along - dy * across},${cy + dy * along + dx * across}`
  const points = [point(ahead, 0), point(-behind, halfWidth), point(-behind, -halfWidth)]
  return `<polygon points="${points.join(' ')}" fill="${fill}"/>`
}

function beltChevrons([x, y], direction, speed) {
  const [dx, dy] = VECTOR[direction]
  const point = (along, across) =>
    `${x + 0.5 + dx * along - dy * across},${y + 0.5 + dy * along + dx * across}`
  const chevron = (tip) =>
    `<polyline points="${point(tip - 0.11, -0.15)} ${point(tip, 0)} ${point(tip - 0.11, 0.15)}"`
    + ` fill="none" stroke="${speed === 2 ? EXPRESS : SLOW}" stroke-width="0.1"`
    + ` stroke-linecap="round" stroke-linejoin="round"/>`
  return speed === 2 ? chevron(0.2) + chevron(0.04) : chevron(0.12)
}

// A steel ring, so a gear is told from the other dots by its shape rather than
// only its colour, with one coloured arrowhead riding it for the way it turns.
function gear([x, y], rotation) {
  const cx = x + 0.5
  const cy = y + 0.5
  const clockwise = rotation === 'CLOCKWISE'
  return `<circle cx="${cx}" cy="${cy}" r="0.46" fill="${GEAR}"/>`
    + `<circle cx="${cx}" cy="${cy}" r="0.17" fill="${FLOOR}"/>`
    + arrowhead(cx, cy - 0.31, clockwise ? VECTOR.EAST : VECTOR.WEST, 0.21, 0.05, 0.155,
      clockwise ? GEAR_CLOCKWISE : GEAR_COUNTERCLOCKWISE)
}

// A push panel is a wall that shoves, and its wall is already drawn, so what
// the icon adds is which way it shoves.
function pushPanel([x, y], direction) {
  const [dx, dy] = VECTOR[direction]
  return arrowhead(x + 0.5 - dx * 0.16, y + 0.5 - dy * 0.16, [dx, dy], 0.26, 0.02, 0.24, WALL)
}

// How far a laser carries: from its emitter until a wall stops it or it leaves
// the board. Drawing the whole span rather than a stub by the nozzle is what
// makes the icon answerable against the rulebook's picture, which draws the
// beam the same way.
function beamCells(layout, at, direction, blocked, covered) {
  const [dx, dy] = VECTOR[direction]
  const cells = [at]
  let [x, y] = at
  while (!blocked.has(`${x},${y},${direction}`)) {
    const [nx, ny] = [x + dx, y + dy]
    if (!covered.has(`${nx},${ny}`)) break
    if (blocked.has(`${nx},${ny},${OPPOSITE[direction]}`)) break
    cells.push([nx, ny])
    ;[x, y] = [nx, ny]
  }
  return cells
}

// One line per beam, so a two- or three-beam laser is told from a single by
// counting, the way the board prints it.
function laser(layout, { at, direction, beams }, blocked, covered) {
  const cells = beamCells(layout, at, direction, blocked, covered)
  const [dx, dy] = VECTOR[direction]
  const [hx, hy] = cells[cells.length - 1]
  // A laser is mounted on the wall behind it, so beam and nozzle both start at
  // that wall's inner face. The far end runs into the wall that stops it,
  // which is drawn over the top.
  const mount = 0.5 - WALL_THICKNESS / 2
  const spread = beams === 1 ? [0] : beams === 2 ? [-0.16, 0.16] : [-0.26, 0, 0.26]
  const line = (across) => {
    const [ax, ay] = [-dy * across, dx * across]
    const x1 = at[0] + 0.5 + ax - dx * mount
    const y1 = at[1] + 0.5 + ay - dy * mount
    const x2 = hx + 0.5 + ax + dx * 0.5
    const y2 = hy + 0.5 + ay + dy * 0.5
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${LASER}"`
      + ` stroke-width="0.09" stroke-linecap="butt"/>`
  }
  // The nozzle, so which end of a beam fires it is visible.
  const nozzle = arrowhead(at[0] + 0.5 - dx * mount, at[1] + 0.5 - dy * mount,
    [dx, dy], 0.28, 0, 0.18, LASER)
  return spread.map(line).join('') + nozzle
}

function wall([x, y], direction) {
  const t = WALL_THICKNESS
  switch (direction) {
    case 'NORTH': return rect(x, y - t / 2, 1, t, WALL)
    case 'SOUTH': return rect(x, y + 1 - t / 2, 1, t, WALL)
    case 'WEST': return rect(x - t / 2, y, t, 1, WALL)
    default: return rect(x + 1 - t / 2, y, t, 1, WALL)
  }
}

export function mapIcon(layout) {
  // Cell units throughout, so the viewBox scales to any course size.
  const width = Math.max(...layout.area.map((area) => area.x + area.width))
  const height = Math.max(...layout.area.map((area) => area.y + area.height))

  // Where a beam stops: the same two-sided rule the board uses, so a wall
  // recorded on either of the cells it divides blocks it.
  const blocked = new Set(layout.walls.flatMap(({ at, directions }) =>
    directions.flatMap((d) => {
      const [dx, dy] = VECTOR[d]
      return [`${at[0]},${at[1]},${d}`, `${at[0] + dx},${at[1] + dy},${OPPOSITE[d]}`]
    })))
  const covered = new Set(layout.area.flatMap(({ x, y, width, height }) =>
    Array.from({ length: height }, (_, j) =>
      Array.from({ length: width }, (_, i) => `${x + i},${y + j}`)).flat()))

  const parts = [
    ...layout.area.map((area) => rect(area.x, area.y, area.width, area.height, FLOOR)),
    ...(layout.pits ?? []).map(([x, y]) => rect(x, y, 1, 1, PIT)),
    ...layout.startTiles.map((at) => square(at, START_INSET, START)),
    ...(layout.conveyors ?? []).flatMap(({ at, speed, direction }) => [
      square(at, BELT_INSET, BELT_TRACK),
      beltChevrons(at, direction, speed),
    ]),
    ...(layout.energySpaces ?? []).map((at) => square(at, ENERGY_INSET, ENERGY)),
    ...(layout.gears ?? []).map(({ at, rotation }) => gear(at, rotation)),
    // Beams cross whatever they pass over, so they go on after the floor is laid.
    ...(layout.boardLasers ?? []).map((spec) => laser(layout, spec, blocked, covered)),
    ...layout.rebootTiles.flatMap(({ at, direction }) => [
      dot(at, 0.44, REBOOT),
      // Cut out of the token, so the way it faces reads without another colour.
      arrowhead(at[0] + 0.5, at[1] + 0.5, VECTOR[direction], 0.34, 0.04, 0.22, FLOOR),
    ]),
    dot([layout.antenna.x, layout.antenna.y], 0.44, ANTENNA),
    // A checkpoint's place in the list is its number, the way the factory reads it.
    ...layout.checkpoints.flatMap((at, index) => [dot(at, 0.48, CHECKPOINT), numeral(at, index + 1)]),
    // Last, so a wall crossing a belt still reads.
    ...layout.walls.flatMap(({ at, directions }) => directions.map((d) => wall(at, d))),
    ...(layout.pushPanels ?? []).map(({ at, direction }) => pushPanel(at, direction)),
  ]

  // Half a wall of margin, so a wall on the board's edge is not cut in half.
  const m = WALL_THICKNESS / 2
  const viewBox = `${-m} ${-m} ${width + WALL_THICKNESS} ${height + WALL_THICKNESS}`

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${parts.join('')}</svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}

if (process.argv[1] === import.meta.filename) {
  console.log(mapIcon(JSON.parse(readFileSync(process.argv[2], 'utf8'))))
}
