/*
 * Author: Nathan Dane - s244832
 */

import type { ReactNode } from 'react'

type PanelProps = {
  children: ReactNode
  className?: string
  label?: string
}

// Provides the shared panel surface.
function Panel({ children, className, label }: PanelProps) {
  const panelClassName = ['panel', 'hud-panel-surface', className].filter(Boolean).join(' ')

  return <section className={panelClassName} aria-label={label}>{children}</section>
}

export default Panel
