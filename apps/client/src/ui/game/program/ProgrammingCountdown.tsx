/*
 * Authors:
 * Eirik Sigurstein - s242338
 * Nathan Dane - s244832
 */

import { useEffect, useState, type CSSProperties } from 'react'
import { PROGRAMMING_DURATION_MS } from '@robo-rally/game-events'

export default function ProgrammingCountdown({ localDeadline, label = 'Programming time remaining' }: {
  label?: string
  localDeadline: number
}) {
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((localDeadline - performance.now()) / 1000)))

  useEffect(() => {
    const update = () => setSeconds(Math.max(0, Math.ceil((localDeadline - performance.now()) / 1000)))
    update()
    const interval = window.setInterval(update, 250)
    return () => window.clearInterval(interval)
  }, [localDeadline])

  return (
    <div
      className="programming-countdown"
      role="timer"
      aria-label={label}
      data-urgent={seconds <= 5 || undefined}
      style={{ '--countdown-fill': `${Math.min(seconds * 1000 / PROGRAMMING_DURATION_MS, 1) * 100}%` } as CSSProperties}
    >
      <span>{seconds}<small>s</small></span>
    </div>
  )
}
