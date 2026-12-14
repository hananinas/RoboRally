export type EntryTab = 'lobbies' | 'resumable' | 'past'

const TABS: readonly (readonly [EntryTab, string])[] = [
  ['lobbies', 'Lobbies'],
  ['resumable', 'Resumable'],
  ['past', 'Past games'],
]

export default function EntryTabs({ active, onSelect }: { active: EntryTab; onSelect: (tab: EntryTab) => void }) {
  return (
    <div role="group" aria-label="Games">
      {TABS.map(([tab, label]) => (
        <button
          className="entry-secondary-button"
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
