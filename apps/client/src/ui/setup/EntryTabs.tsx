/*
 * Author: Nathan Dane - s244832
 */

export type EntryTab = 'lobbies' | 'resumable' | 'past'

const TABS: readonly (readonly [EntryTab, string])[] = [
  ['lobbies', 'Lobbies'],
  ['resumable', 'Saved games'],
  ['past', 'Past games'],
]

export default function EntryTabs({ active, onSelect }: { active: EntryTab; onSelect: (tab: EntryTab) => void }) {
  return (
    <div className="entry-tabs" role="group" aria-label="Games">
      {TABS.map(([tab, label]) => (
        <button
          type="button"
          key={tab}
          aria-pressed={tab === active}
          onClick={() => onSelect(tab)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
