import { isRoutine, type UpgradeName } from '@robo-rally/game-events'
import { cardPresentation } from '../program/cardInstructions.ts'

export default function UpgradeIcon({ upgrade }: { upgrade: UpgradeName }) {
  if (isRoutine(upgrade)) return <img alt="" src={cardPresentation[upgrade].icon} draggable={false} />
  if (upgrade === 'FIREWALL' || upgrade === 'MEMORY_STICK' || upgrade === 'DOUBLE_BARREL_LASER')
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 48 48"
        stroke="currentColor"
        fill="none"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {upgrade === 'FIREWALL' ? (
          <>
            <path d="M24 4 41 11v11q0 13-17 22Q7 35 7 22V11Z" fill="currentColor" fillOpacity=".13" />
            <path d="M13 18h22M13 25h22M18 32h12M24 18v7M18 25v6M30 25v6" />
          </>
        ) : upgrade === 'MEMORY_STICK' ? (
          <g transform="rotate(-35 24 24)">
            <rect x="4" y="13" width="40" height="22" rx="3" />
            <path d="M5 29h38M12 30v5m6-5v5m6-5v5m6-5v5m6-5v5" />
            <path strokeWidth="5" d="M13 20v3m7-3v3m8-3v3m7-3v3" />
          </g>
        ) : (
          <>
            <path d="M5 9h12v30H5zM17 13h11v7H17m0 8h11v7H17M33 16.5h11M33 31.5h11M10 17v14" />
          </>
        )}
      </svg>
    )
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {upgrade === 'HOVER_UNIT' ? (
        <>
          <path d="M7 51h11l4 6h20l4-6h11" opacity=".7" />
          <path d="M21 39l-4 5m15-5v7m11-7 4 5" />
          <path d="M17 25c1-10 6-16 15-16s14 6 15 16" fill="currentColor" fillOpacity=".24" />
          <path d="M24 18q3-4 7-4" />
          <path d="M15 24h34l8 6-6 4H13l-6-4z" fill="currentColor" />
          <path d="M18 29h3m10 0h3m10 0h3" stroke="#354b5e" />
        </>
      ) : (
        <>
          <path d="M26 11V7h12v4" />
          <rect x="15" y="12" width="34" height="44" rx="6" fill="currentColor" fillOpacity=".15" />
          <path d="M35 19 23 36h9l-3 13 13-18H32z" fill="currentColor" strokeWidth="1.5" />
          <path d="M6 22h3m-4 9h4m-3 9h3m46-18h3m-3 9h4m-4 9h3" />
        </>
      )}
    </svg>
  )
}
