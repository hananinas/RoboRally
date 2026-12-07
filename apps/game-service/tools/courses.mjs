// The rulebook courses (pages 16-23), each a placement of gameboards plus the
// checkpoints and reboot tokens that course calls for.
//
//   node tools/courses.mjs "Dizzy Highway"   # the layout alone, to read
//   node tools/courses.mjs --sql > migrations/0006_remaining_courses.sql
//
// The migration is generated: add a course here and regenerate rather than
// editing the SQL, which is overwritten.
//
// Only the next migration is generated. The ones already applied are history —
// a layout cannot be edited once a game has been played on it, so a correction
// becomes a new row and the old one is retired. See SEEDED and SUPERSEDED.
import { compose, formatLayout } from './compose.mjs'
import { mapIcon } from './mapIcon.mjs'

export const COURSES = {
  'Dizzy Highway': {
    id: 'd16dc2b7-82db-4c0d-8523-2ae1d668a90b',
    boards: [['Start A', [0, 0]], ['5B', [3, 0]]],
    checkpoints: [[12, 3]],
    rebootTiles: [{ at: [7, 3], direction: 'SOUTH' }],
  },
  'Risky Crossing': {
    id: 'edceaafa-17c3-4542-aa94-8e6b2961399d',
    boards: [['Start A', [0, 0]], ['5A', [3, 0]]],
    checkpoints: [[8, 7], [11, 0]],
    rebootTiles: [{ at: [4, 9], direction: 'NORTH' }],
  },
  'High Octane': {
    id: '77a16137-997c-4c94-a9f0-32d08f489323',
    boards: [['Start A', [0, 0]], ['4B', [3, 0]]],
    checkpoints: [[12, 3], [5, 6]],
    rebootTiles: [{ at: [7, 0], direction: 'WEST' }],
  },
  'Sprint Cramp': {
    id: '0e263e9f-363c-49dc-9e88-9c7e20d551b2',
    boards: [['Start B', [0, 0]], ['5A', [3, 0]]],
    checkpoints: [[12, 8], [5, 2], [4, 9]],
    rebootTiles: [{ at: [12, 0], direction: 'SOUTH' }],
  },
  'Corridor Blitz': {
    id: '6238f41b-0adc-4eae-8148-c8a633bc4051',
    boards: [['Start A', [0, 0]], ['2B', [3, 0]]],
    checkpoints: [[8, 1], [9, 8]],
    rebootTiles: [{ at: [3, 5], direction: 'NORTH' }],
  },
  'Fractionation': {
    id: '0ae3b417-8dde-475f-9bd3-0dbe3837c887',
    boards: [['Start A', [0, 0]], ['6A', [3, 0]]],
    checkpoints: [[12, 9], [12, 0], [9, 9]],
    rebootTiles: [{ at: [5, 4], direction: 'EAST' }],
  },
  'Burnout': {
    id: 'f02b92ea-1f33-4b9a-8dac-a6e2bc983414',
    boards: [['Start B', [0, 0]], ['2B', [3, 0], 90]],
    checkpoints: [[11, 5], [3, 0], [12, 9]],
    rebootTiles: [{ at: [0, 6], direction: 'EAST' }],
  },
  // Its reboot token sits on the start board, though the course prints no rule
  // saying so, unlike the others that do it.
  'Lost Bearings': {
    id: 'c6640235-f7aa-481a-8118-b34d6221d496',
    boards: [['Start A', [0, 0]], ['1A', [3, 0]]],
    checkpoints: [[11, 4], [4, 5], [8, 2], [8, 7]],
    rebootTiles: [{ at: [0, 0], direction: 'EAST' }],
  },
  'Passing Lane': {
    id: 'c8afb628-3da8-464b-be3e-0c7e41863d47',
    boards: [['Start B', [0, 0]], ['4B', [3, 0], 270], ['5B', [13, 0], 90]],
    checkpoints: [[17, 3], [6, 6], [22, 7]],
    rebootTiles: [
      { at: [18, 0], direction: 'SOUTH' },
      { at: [10, 9], direction: 'NORTH' },
    ],
  },
  // Its checkpoints ride the conveyor belts they are placed on, which no rule
  // here implements; the layout records where they start.
  'Twister': {
    id: '36d5dc6d-e49d-4ef3-9571-abfe41776a7a',
    boards: [['Start A', [0, 0]], ['6B', [3, 0], 180]],
    checkpoints: [[10, 1], [6, 7], [5, 3], [9, 7]],
    rebootTiles: [{ at: [0, 7], direction: 'EAST' }],
  },
  'Dodge This': {
    id: '24f1c1cf-33e1-4d89-82e8-8a59df9f1b48',
    boards: [['Start A', [0, 0]], ['4A', [3, 0]]],
    checkpoints: [[8, 6], [12, 9], [8, 3]],
    rebootTiles: [{ at: [4, 9], direction: 'NORTH' }],
  },
  // The rulebook's setup text calls for Start B; its picture draws Start A.
  // Both start boards are three by ten, so only the start tiles differ and
  // everything else sits where the picture puts it. The text wins.
  'Chop Shop Challenge': {
    id: 'd1e3a607-540b-42c0-ba3a-3746bc669a0e',
    boards: [['Start B', [0, 0]], ['2A', [3, 0], 180], ['3A', [13, 0]]],
    checkpoints: [[6, 6], [10, 4], [14, 7], [22, 1], [17, 3], [22, 9]],
    rebootTiles: [
      { at: [15, 0], direction: 'WEST' },
      { at: [4, 9], direction: 'EAST' },
    ],
  },
  // A plus: 3A above 1A down the middle, with the start board and 4A standing
  // out either side at half height. The first course that is not a rectangle,
  // and the first with a reboot token on each of its gameboards.
  'Undertow': {
    id: '8bc87fe8-c381-43d1-a893-3c33a71ce5c9',
    boards: [['3A', [3, 0]], ['Start B', [0, 5]], ['1A', [3, 10], 90], ['4A', [13, 5], 90]],
    checkpoints: [[8, 1], [22, 8], [8, 16], [5, 11], [20, 13]],
    rebootTiles: [
      { at: [4, 2], direction: 'EAST' },
      { at: [3, 16], direction: 'NORTH' },
      { at: [17, 14], direction: 'NORTH' },
    ],
  },
  'Heavy Merge Area': {
    id: 'c92a9c7a-535c-448c-9c1f-2cd1e478293a',
    boards: [['1B', [0, 0], 270], ['Start A', [10, 0], 180]],
    checkpoints: [[2, 9], [6, 4], [9, 9], [0, 0]],
    rebootTiles: [{ at: [12, 7], direction: 'WEST' }],
  },
  'Death Trap': {
    id: 'd3ed29c5-e80c-4bb8-8bf6-ec32940236c5',
    boards: [['2A', [0, 0], 90], ['Start A', [10, 0], 180]],
    checkpoints: [[1, 7], [4, 4], [7, 8], [8, 2], [0, 1]],
    rebootTiles: [{ at: [12, 9], direction: 'WEST' }],
  },
  // A T: three boards in a row with the start board laid flat beneath the
  // middle one, so the course is ten cells deep except under its centre.
  'Pilgrimage': {
    id: '5fe5519f-7c1e-4a0a-9611-f614e7129901',
    boards: [['5B', [0, 0]], ['4B', [10, 0], 270], ['1B', [20, 0], 90], ['Start A', [10, 10], 270]],
    checkpoints: [[7, 1], [13, 8], [21, 4]],
    rebootTiles: [
      { at: [13, 4], direction: 'EAST' },
      { at: [5, 5], direction: 'EAST' },
      { at: [23, 9], direction: 'NORTH' },
    ],
  },
  'Gear Stripper': {
    id: '5af79356-f9f4-49f8-ad4e-ed0699e520e4',
    boards: [['3B', [0, 0]], ['1B', [10, 0], 270], ['Start A', [5, 10], 270]],
    checkpoints: [[1, 6], [19, 1], [5, 3]],
    rebootTiles: [
      { at: [1, 2], direction: 'EAST' },
      { at: [10, 9], direction: 'WEST' },
    ],
  },
  // Every checkpoint sits on the wall a board laser fires from.
  'Extra Crispy': {
    id: 'a7549ba3-58a3-443d-95af-1701d172ed0e',
    boards: [['Start A', [0, 0]], ['4A', [3, 0], 90]],
    checkpoints: [[10, 2], [5, 7], [10, 7], [5, 2]],
    rebootTiles: [{ at: [0, 0], direction: 'EAST' }],
  },
  // The largest: five boards in two rows, twenty-three cells across and twenty
  // deep, with a reboot token on four of them.
  'Burn Run': {
    id: '380d4dc5-01f4-4578-a8d4-270d287de071',
    boards: [
      ['Start B', [0, 0]], ['5A', [3, 0], 180], ['1A', [13, 0], 90],
      ['4B', [3, 10]], ['6A', [13, 10]],
    ],
    checkpoints: [[7, 19], [17, 16], [19, 1], [7, 3], [5, 12], [20, 12]],
    rebootTiles: [
      { at: [20, 0], direction: 'WEST' },
      { at: [12, 9], direction: 'NORTH' },
      { at: [3, 11], direction: 'EAST' },
      { at: [13, 19], direction: 'NORTH' },
    ],
  },
}

// The rulebook's five difficulties, hardest last. The rank is stored so the
// service can order by it and the picker can group what it is handed without
// knowing a thing about what the grades are.
const DIFFICULTIES = ['Starter', 'Beginner', 'Intermediate', 'Advanced', 'Robots. Must. Die.']
const GAME_LENGTHS = ['Short', 'Medium', 'Long']

// Ungraded is for a map that is not a rulebook course, which is only ever the
// two the tests are written against.
const UNGRADED = 'Ungraded'

// How the rulebook grades each course, and how long it says a game runs.
// Neither belongs in the layout: they say nothing about the board, and a
// layout may never be edited once a game has been played on it.
const GRADING = {
  'Dizzy Highway': ['Starter', 'Short'],
  'Risky Crossing': ['Beginner', 'Short'],
  'High Octane': ['Beginner', 'Medium'],
  'Sprint Cramp': ['Beginner', 'Short'],
  'Corridor Blitz': ['Beginner', 'Short'],
  'Fractionation': ['Beginner', 'Medium'],
  'Burnout': ['Intermediate', 'Medium'],
  'Lost Bearings': ['Intermediate', 'Medium'],
  'Passing Lane': ['Intermediate', 'Medium'],
  'Twister': ['Intermediate', 'Medium'],
  'Dodge This': ['Advanced', 'Medium'],
  'Chop Shop Challenge': ['Advanced', 'Long'],
  'Undertow': ['Advanced', 'Long'],
  'Heavy Merge Area': ['Advanced', 'Long'],
  'Death Trap': ['Advanced', 'Long'],
  'Pilgrimage': ['Robots. Must. Die.', 'Long'],
  'Gear Stripper': ['Robots. Must. Die.', 'Long'],
  'Extra Crispy': ['Robots. Must. Die.', 'Short'],
  'Burn Run': ['Robots. Must. Die.', 'Long'],
}

// Courses whose seeded row is still the right one. Everything else is written
// by the migration this tool generates.
const SEEDED = ['Dizzy Highway', 'Lost Bearings']

// Rows an applied migration wrote that this one retires, because the boards
// they were composed from have since been corrected: 2B's two board lasers
// stood at the far end of their beams, 4A was missing a wall, and two of
// Undertow's reboot tokens faced the wrong way. A layout cannot be edited, so
// each becomes a new row and the old id keeps pointing at the board its games
// were played on.
const SUPERSEDED = {
  'Corridor Blitz': '0d3f9e5c-5a41-4c7e-9b2a-6f8d1c4e7a05',
  'Dodge This': '1ab58d1e-7516-4c09-9f42-9adb5d545ef5',
  'Undertow': 'd1003110-c8c4-41da-a095-a624f85073d0',
  'Extra Crispy': '5a1ce568-60d6-4d6d-9fc1-ae54bb834c99',
  'Burnout': 'e46980c2-d9f0-4ef8-b02b-42ce83aa29da',
}

export const layoutFor = (name) => compose(COURSES[name])

function migration() {
  const pending = Object.keys(COURSES).filter((name) => !SEEDED.includes(name))

  const inserts = pending.map((name) => {
    const layout = layoutFor(name)
    return `INSERT INTO maps (id, name, icon, layout) VALUES (\n`
      + `  '${COURSES[name].id}',\n`
      + `  '${name}',\n`
      + `  '${mapIcon(layout)}',\n`
      + `  '\n  ${formatLayout(layout)}\n  '\n`
      + `);`
  })

  const retired = Object.values(SUPERSEDED).map((id) => `'${id}'`).join(', ')
  const added = pending.map((name) => `'${COURSES[name].id}'`).join(',\n  ')

  // An icon is drawn from its layout, so it goes stale when the drawing gains a
  // mark. An icon may be rewritten in place, unlike the layout, so the rows this
  // migration leaves alone are redrawn rather than replaced.
  const redrawn = SEEDED.map((name) =>
    `UPDATE maps SET icon = '${mapIcon(layoutFor(name))}'\n  WHERE id = '${COURSES[name].id}';`)

  return [
    '-- migrate:up',
    '-- Generated by tools/courses.mjs; edit the courses there and regenerate.',
    '--',
    '-- The twelve racing courses the first seed left out, and replacements for',
    '-- the five it wrote from boards that have since been corrected. A layout is',
    '-- immutable once written, so a correction is a new row and the old one is',
    '-- retired: a stored game still rebuilds the board it was played on, and the',
    '-- lobby offers only the corrected one.',
    ...inserts,
    '',
    `UPDATE maps SET retired_at = unixepoch() WHERE id IN (${retired});`,
    '',
    ...redrawn,
    '',
    '-- migrate:down',
    `UPDATE maps SET retired_at = NULL WHERE id IN (${retired});`,
    '',
    `DELETE FROM maps WHERE id IN (\n  ${added}\n);`,
    '',
  ].join('\n')
}

// A grade is an id into its own table, so the labels and the order they read
// in are data: adding a difficulty is an insert, and nothing in the service
// or the client needs to know what the grades are.
const idOf = (label) => label.toLowerCase().replaceAll(/[^a-z]+/g, '-').replace(/-$/, '')
const quoted = (value) => `'${value.replaceAll("'", "''")}'`

function gradeRows(table, labels) {
  const rows = [UNGRADED, ...labels].map((label, rank) =>
    `  (${quoted(idOf(label))}, ${quoted(label)}, ${rank})`)
  return `INSERT INTO ${table} (id, label, rank) VALUES\n${rows.join(',\n')};`
}

// 0006 is written already, so grading lands in its own migration. SQLite
// cannot add a column that references another table, so maps is rebuilt the
// way 0004 rebuilt games, and its trigger goes back on afterwards.
function gradingMigration() {
  const set = Object.entries(GRADING).map(([name, [difficulty, length]]) =>
    `UPDATE maps SET difficulty_id = ${quoted(idOf(difficulty))},`
    + ` game_length_id = ${quoted(idOf(length))}\n`
    + `  WHERE id = '${COURSES[name].id}';`)

  const table = (name) => [
    `CREATE TABLE ${name} (`,
    '  id TEXT PRIMARY KEY,',
    '  label TEXT NOT NULL,',
    '  rank INTEGER NOT NULL UNIQUE',
    ') STRICT;',
  ].join('\n')

  return [
    '-- migrate:up transaction:false',
    '-- Generated by tools/courses.mjs; edit the grading there and regenerate.',
    '--',
    '-- How the rulebook grades each course, and how long it says a game runs.',
    '-- Neither belongs in the layout: they say nothing about the board, and a',
    '-- layout may not be edited once a game has been played on it.',
    '--',
    '-- The grades are rows rather than a constraint so that their labels and',
    '-- their order are data. The service orders by rank and hands the labels',
    '-- on, which leaves the picker nothing to know about them.',
    'PRAGMA foreign_keys = off;',
    '',
    'BEGIN;',
    '',
    table('difficulties'),
    '',
    gradeRows('difficulties', DIFFICULTIES),
    '',
    table('game_lengths'),
    '',
    gradeRows('game_lengths', GAME_LENGTHS),
    '',
    '-- Rebuilt rather than altered: SQLite will not add a column that',
    '-- references another table. The copy inserts, so the layout trigger that',
    '-- goes back on below would not have objected anyway.',
    'CREATE TABLE maps_new (',
    '  id TEXT PRIMARY KEY,',
    '  name TEXT NOT NULL,',
    '  icon TEXT NOT NULL,',
    '  layout TEXT NOT NULL CHECK (json_valid(layout)),',
    '  retired_at INTEGER,',
    `  difficulty_id TEXT NOT NULL REFERENCES difficulties (id),`,
    `  game_length_id TEXT NOT NULL REFERENCES game_lengths (id)`,
    ') STRICT;',
    '',
    'INSERT INTO maps_new (id, name, icon, layout, retired_at, difficulty_id, game_length_id)',
    `SELECT id, name, icon, layout, retired_at, ${quoted(idOf(UNGRADED))}, ${quoted(idOf(UNGRADED))}`,
    'FROM maps;',
    '',
    'DROP TABLE maps;',
    '',
    'ALTER TABLE maps_new RENAME TO maps;',
    '',
    'CREATE TRIGGER maps_layout_immutable',
    'BEFORE UPDATE OF layout ON maps',
    'FOR EACH ROW',
    'WHEN NEW.layout IS NOT OLD.layout',
    'BEGIN',
    `  SELECT RAISE(ABORT, 'maps.layout is immutable; insert a new map row instead');`,
    'END;',
    '',
    ...set,
    '',
    'COMMIT;',
    '',
    'PRAGMA foreign_keys = on;',
    '',
    '-- migrate:down transaction:false',
    'PRAGMA foreign_keys = off;',
    '',
    'BEGIN;',
    '',
    'CREATE TABLE maps_old (',
    '  id TEXT PRIMARY KEY,',
    '  name TEXT NOT NULL,',
    '  icon TEXT NOT NULL,',
    '  layout TEXT NOT NULL CHECK (json_valid(layout)),',
    '  retired_at INTEGER',
    ') STRICT;',
    '',
    'INSERT INTO maps_old (id, name, icon, layout, retired_at)',
    'SELECT id, name, icon, layout, retired_at FROM maps;',
    '',
    'DROP TABLE maps;',
    '',
    'ALTER TABLE maps_old RENAME TO maps;',
    '',
    'CREATE TRIGGER maps_layout_immutable',
    'BEFORE UPDATE OF layout ON maps',
    'FOR EACH ROW',
    'WHEN NEW.layout IS NOT OLD.layout',
    'BEGIN',
    `  SELECT RAISE(ABORT, 'maps.layout is immutable; insert a new map row instead');`,
    'END;',
    '',
    'DROP TABLE game_lengths;',
    '',
    'DROP TABLE difficulties;',
    '',
    'COMMIT;',
    '',
    'PRAGMA foreign_keys = on;',
    '',
  ].join('\n')
}

if (process.argv[1] === import.meta.filename) {
  const arg = process.argv[2]
  if (arg === '--sql') {
    process.stdout.write(migration())
  } else if (arg === '--sql-grading') {
    process.stdout.write(gradingMigration())
  } else if (COURSES[arg] === undefined) {
    throw new Error(`No such course: ${arg}. Known: ${Object.keys(COURSES).join(', ')}`)
  } else {
    console.log(formatLayout(layoutFor(arg)))
  }
}
