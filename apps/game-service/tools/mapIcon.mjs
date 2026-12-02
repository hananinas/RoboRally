// Draws a map's picker icon from its own layout, so the two cannot disagree and
// every course is drawn the same way. Run it when writing a seed migration:
//
//   node tools/mapIcon.mjs path/to/layout.json
//
// It draws what the board draws, in the board's colours, plus the start tiles:
// where a course seats its players is a question the picker has to answer and
// the board does not.
import { readFileSync } from 'node:fs'

const FLOOR = '#4b5563'
const PIT = '#111827'
const EXPRESS = '#38bdf8'
const SLOW = '#4ade80'
const WALL = '#facc15'
const CHECKPOINT = '#ef4444'
const REBOOT = '#f59e0b'
const GEAR = '#9ca3af'
const ANTENNA = '#e5e7eb'
const START = '#a78bfa'

// Near cell-sized: in the picker a cell is only a handful of pixels across.
const BELT_INSET = 0.06
const START_INSET = 0.12
const WALL_THICKNESS = 0.42

const rect = (x, y, width, height, fill) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`

const square = ([x, y], inset, fill) =>
  rect(x + inset, y + inset, 1 - inset * 2, 1 - inset * 2, fill)

const dot = ([x, y], radius, fill) =>
  `<circle cx="${x + 0.5}" cy="${y + 0.5}" r="${radius}" fill="${fill}"/>`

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

  const parts = [
    ...layout.area.map((area) => rect(area.x, area.y, area.width, area.height, FLOOR)),
    ...(layout.pits ?? []).map(([x, y]) => rect(x, y, 1, 1, PIT)),
    ...layout.startTiles.map((at) => square(at, START_INSET, START)),
    ...(layout.conveyors ?? []).map(({ at, speed }) =>
      square(at, BELT_INSET, speed === 2 ? EXPRESS : SLOW)),
    ...(layout.gears ?? []).map(({ at }) => dot(at, 0.48, GEAR)),
    ...layout.rebootTiles.map((at) => dot(at, 0.44, REBOOT)),
    dot([layout.antenna.x, layout.antenna.y], 0.44, ANTENNA),
    ...layout.checkpoints.map((at) => dot(at, 0.48, CHECKPOINT)),
    // Last, so a wall crossing a belt still reads.
    ...layout.walls.flatMap(({ at, directions }) => directions.map((d) => wall(at, d))),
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
