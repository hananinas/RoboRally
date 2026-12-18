/*
 * Authors:
 * Nathan Dane - s244832
 * Abid - s252729
 * Hanan Choudhary Hadayat- s253866
 * Pratha - s261483
 * Eirik Sigurstein - s242338
 * Malte Janssen - s254294
 */

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { ProgramCard as Card } from '../../../domain/game/gameState.ts'
import ProgramCard from './ProgramCard.tsx'
import type useCardDrag from './useCardDrag.ts'

type ProgrammingHandProps = {
  cards: readonly Card[]
  registeredCardIds: ReadonlySet<string>
  playedCardIds?: ReadonlySet<string>
  disabled: boolean
  retired?: boolean
  highlightedIndex: number | null
  onHighlightCard: (cardIndex: number, focus?: boolean) => void
  cardDrag: Pick<ReturnType<typeof useCardDrag>, 'dragHandlers' | 'isDragging' | 'fan'>
}

function ProgrammingHand({
  cards,
  registeredCardIds,
  playedCardIds,
  disabled,
  retired,
  highlightedIndex,
  onHighlightCard,
  cardDrag: { dragHandlers, isDragging, fan },
}: ProgrammingHandProps) {
  const handRef = useRef<HTMLElement>(null)
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([])
  const [domOrder, setDomOrder] = useState(cards)
  const renderedCards = domOrder.length === cards.length && domOrder.every((card) => cards.includes(card))
    ? domOrder : cards

  useLayoutEffect(() => {
    const hand = handRef.current
    if (!hand || hand.hasAttribute('data-retired') || matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const style = getComputedStyle(hand)
    const duration = Number.parseFloat(style.getPropertyValue('--hud-card-motion-duration'))
    const delay = Number.parseFloat(style.getPropertyValue('--hud-card-deal-stagger'))
    const easing = style.getPropertyValue('--hud-card-motion-ease').trim()
    const slots = [...hand.querySelectorAll<HTMLElement>('.programming-hand__slot:not([data-outside-fan])')]
    const animations = slots.map((slot, index) => slot.animate(
      [{ translate: '0 var(--hand-travel)' }, { translate: 'none' }],
      { duration, delay: index * delay, easing, fill: 'backwards' },
    ))
    return () => animations.forEach((animation) => animation.cancel())
  }, [])

  useLayoutEffect(() => {
    if (domOrder === cards) return
    const hand = handRef.current
    if (!hand || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDomOrder(cards)
      return
    }

    // Keep keyed nodes in place until their visual reorder has finished.
    const duration = Number.parseFloat(getComputedStyle(hand).getPropertyValue('--hud-card-motion-duration'))
    let commitFrame = 0
    const timeout = window.setTimeout(() => {
      commitFrame = requestAnimationFrame(() => setDomOrder(cards))
    }, duration)
    return () => {
      window.clearTimeout(timeout)
      cancelAnimationFrame(commitFrame)
    }
  }, [cards, domOrder])

  useEffect(() => {
    if (highlightedIndex === null) return

    const card = cardRefs.current[highlightedIndex]
    if (card && document.activeElement !== card) card.focus({ preventScroll: true })
  }, [highlightedIndex])

  const lastSlot = Math.max(0, fan.length - 1)
  const center = lastSlot / 2

  return (
    <section
      ref={handRef}
      className="programming-hand"
      aria-label="Programming hand"
      data-retired={retired || undefined}
      style={{ '--fan-intervals': Math.max(1, lastSlot) } as CSSProperties}
    >
      {renderedCards.map((card) => {
        const index = cards.indexOf(card)
        const slot = fan.indexOf(card)
        const registered = registeredCardIds.has(card.id)
        const offset = (slot === -1 ? Math.min(index, lastSlot) : slot) - center
        return (
          <div
            key={card.id}
            className="programming-hand__slot"
            aria-hidden={registered || undefined}
            data-outside-fan={slot === -1 || undefined}
            style={{
              zIndex: slot,
              '--fan-offset': offset,
              '--fan-angle': `${offset * 3.5}deg`,
              '--fan-drop': `${offset ** 2 * 0.1}rem`,
            } as CSSProperties}
          >
            <ProgramCard
              ref={(node) => { cardRefs.current[index] = node }}
              card={card}
              size="hand"
              data-played={playedCardIds?.has(card.id) || undefined}
              disabled={registered || disabled}
              dragging={isDragging(card)}
              {...dragHandlers(card)}
              onMouseEnter={() => onHighlightCard(index, false)}
              onFocus={() => onHighlightCard(index)}
            />
          </div>
        )
      })}
    </section>
  )
}

export default ProgrammingHand
