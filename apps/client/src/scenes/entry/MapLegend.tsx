import type { ReactNode } from 'react'

// Each mark is drawn the way a map icon draws it, on a square of board floor,
// and in the same colours: the icon bakes them in, these read them back out of
// map-palette.css. Geometry mirrors apps/game-service/tools/mapIcon.mjs, scaled
// from its one-unit cell to sixteen.
function Swatch({ children }: { children: ReactNode }) {
  return (
    <svg className="map-legend__swatch" viewBox="0 0 16 16" aria-hidden="true">
      <rect width="16" height="16" fill="var(--map-floor)" />
      {children}
    </svg>
  )
}

const beltCell = <rect x="0.96" y="0.96" width="14.08" height="14.08" fill="var(--map-belt-track)" />

const chevron = (points: string, stroke: string) => (
  <polyline
    points={points} fill="none" stroke={stroke}
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"
  />
)

const ENTRIES: readonly { label: string; mark: ReactNode }[] = [
  {
    label: 'Start positions',
    mark: <rect x="1.92" y="1.92" width="12.16" height="12.16" fill="var(--map-start)" />,
  },
  {
    label: 'Express belt, moves two',
    mark: <>
      {beltCell}
      {chevron('9.44,5.6 11.2,8 9.44,10.4', 'var(--map-express)')}
      {chevron('6.88,5.6 8.64,8 6.88,10.4', 'var(--map-express)')}
    </>,
  },
  {
    label: 'Belt, moves one',
    mark: <>
      {beltCell}
      {chevron('8.16,5.6 9.92,8 8.16,10.4', 'var(--map-belt)')}
    </>,
  },
  {
    label: 'Checkpoint',
    mark: <>
      <circle cx="8" cy="8" r="7.68" fill="var(--map-checkpoint)" />
      <text
        x="8" y="8" fill="var(--map-checkpoint-number)" fontFamily="sans-serif"
        fontSize="11.8" fontWeight="700" textAnchor="middle" dominantBaseline="central"
      >1</text>
    </>,
  },
  {
    label: 'Reboot token, facing the way it points',
    mark: <>
      <circle cx="8" cy="8" r="7.04" fill="var(--map-reboot)" />
      <polygon points="13.44,8 7.36,11.52 7.36,4.48" fill="var(--map-floor)" />
    </>,
  },
  { label: 'Priority antenna', mark: <circle cx="8" cy="8" r="7.04" fill="var(--map-antenna)" /> },
  {
    label: 'Gear, turns right',
    mark: <>
      <circle cx="8" cy="8" r="7.36" fill="var(--map-gear)" />
      <circle cx="8" cy="8" r="2.72" fill="var(--map-floor)" />
      <polygon points="11.36,3.04 7.2,5.52 7.2,0.56" fill="var(--map-gear-right)" />
    </>,
  },
  {
    label: 'Gear, turns left',
    mark: <>
      <circle cx="8" cy="8" r="7.36" fill="var(--map-gear)" />
      <circle cx="8" cy="8" r="2.72" fill="var(--map-floor)" />
      <polygon points="4.64,3.04 8.8,0.56 8.8,5.52" fill="var(--map-gear-left)" />
    </>,
  },
  { label: 'Pit', mark: <rect width="16" height="16" fill="var(--map-pit)" /> },
  { label: 'Energy space', mark: <rect x="4.8" y="4.8" width="6.4" height="6.4" fill="var(--map-energy)" /> },
  { label: 'Wall', mark: <rect x="13.92" width="2.08" height="16" fill="var(--map-wall)" /> },
  {
    label: 'Push panel, shoves the way it points',
    mark: <>
      <rect width="2.08" height="16" fill="var(--map-wall)" />
      <polygon points="9.6,8 5.12,11.84 5.12,4.16" fill="var(--map-wall)" />
    </>,
  },
  {
    // One line per beam, so a laser that fires two or three is counted rather
    // than measured; the nozzle marks the end it fires from.
    label: 'Board laser, a line for each beam',
    mark: <>
      <rect width="2.08" height="16" fill="var(--map-wall)" />
      <line x1="2.08" y1="8" x2="16" y2="8" stroke="var(--map-laser)" strokeWidth="1.44" />
      <polygon points="6.56,8 2.08,10.88 2.08,5.12" fill="var(--map-laser)" />
    </>,
  },
]

export default function MapLegend() {
  return (
    <dl className="map-legend" aria-label="What the map pictures show">
      {ENTRIES.map(({ label, mark }) => (
        <div className="map-legend__entry" key={label}>
          <dt><Swatch>{mark}</Swatch></dt>
          <dd>{label}</dd>
        </div>
      ))}
    </dl>
  )
}
