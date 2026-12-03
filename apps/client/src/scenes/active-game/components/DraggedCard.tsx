import type { CSSProperties } from 'react'
import { ProgramCardFace } from './ProgramCard.tsx'
import type { CardDrag } from './useCardDrag.ts'


function DraggedCard({ drag }: { drag: CardDrag }) {
  return (
    <div
      aria-hidden="true"
      data-moving={drag.moved}
      data-register-target={drag.registerTarget !== null || undefined}
      data-card-id={drag.card.id}
      className="program-card program-card--hand dragged-card"
      style={{
        left: drag.x,
        top: drag.y,
        '--register-snap-x': `${drag.registerTarget?.x ?? 0}px`,
        '--register-snap-y': `${drag.registerTarget?.y ?? 0}px`,
        '--pickup-x': `${drag.pickupOffset.x}px`,
        '--pickup-y': `${drag.pickupOffset.y}px`,
      } as CSSProperties}
    >
      <ProgramCardFace instruction={drag.card.instruction} />
    </div>
  )
}

export default DraggedCard
