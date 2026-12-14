import type { ReactNode } from 'react'

export default function LeaveGameButton({ onLeave, disabled, children = 'Leave game' }: {
  onLeave: () => void
  disabled: boolean
  children?: ReactNode
}) {
  return (
    <button className="game-popup__action game-popup__leave" type="button" onClick={onLeave} disabled={disabled}>
      {children}
    </button>
  )
}
