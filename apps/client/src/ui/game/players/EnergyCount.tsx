/*
 * Author: Abid - s252729
 */

// A player's energy reserve: a cube with a bolt, then the count.
export default function EnergyCount({ energy }: { energy: number }) {
  return (
    <span className="energy-count" role="img" aria-label={`${energy} energy`}>
      <svg className="energy-count__cube" viewBox="0 0 20 20" focusable="false" aria-hidden="true">
        <rect x="3" y="3" width="14" height="14" rx="2.5" />
        <path d="M11 5.5 6.5 11H10l-1 3.5L13.5 9H10z" />
      </svg>
      <span className="energy-count__value">{energy}</span>
    </span>
  )
}
