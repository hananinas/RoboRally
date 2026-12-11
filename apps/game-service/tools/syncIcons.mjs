// Rewrites each seeded map's icon from the layout stored beside it, so an icon
// can never drift from the board it depicts:
//
//   node tools/syncIcons.mjs migrations/0003_create_maps.sql
//
// Only the icon literal changes; the rest of the file is left as written. The
// course migration is generated whole by courses.mjs and needs none of this.
import { readFileSync, writeFileSync } from 'node:fs'
import { mapIcon } from './mapIcon.mjs'

// The four literals a seed INSERT passes, in order: id, name, icon, layout.
// Base64 and JSON both lack apostrophes, so the quotes delimit cleanly.
const INSERT
  = /(INSERT INTO maps \(id, name, icon, layout\) VALUES \(\s*'[^']*',\s*'([^']*)',\s*')[^']*('\s*,\s*'(\s*\{[\s\S]*?\}\s*)')/g

let rewritten = 0

for (const file of process.argv.slice(2)) {
  const before = readFileSync(file, 'utf8')
  const names = []
  const after = before.replace(INSERT, (whole, head, name, tail, layout) => {
    const replaced = `${head}${mapIcon(JSON.parse(layout))}${tail}`
    if (replaced !== whole) names.push(name)
    return replaced
  })

  if (names.length === 0) {
    console.log(`${file}: already in step`)
    continue
  }
  writeFileSync(file, after)
  rewritten += names.length
  console.log(`${file}: rewrote ${names.join(', ')}`)
}

if (rewritten === 0) process.exitCode = 0
