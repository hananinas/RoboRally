/*
 * Author: Nathan Dane - s244832
 */

import { flushSync } from 'react-dom'

function cardPose(card: HTMLElement) {
  const surface = card.closest<HTMLElement>('.register__card') ?? card
  const bounds = surface.getBoundingClientRect()
  const slot = card.closest('.programming-hand__slot')
  const style = getComputedStyle(surface)
  const transform = slot ? getComputedStyle(slot).transform : style.transform
  const matrix = transform === 'none' ? new DOMMatrix() : new DOMMatrix(transform)

  return {
    left: `${bounds.left + bounds.width / 2}px`,
    top: `${bounds.top + bounds.height / 2}px`,
    width: style.width,
    height: style.height,
    borderRadius: style.borderRadius,
    rotate: style.rotate === 'none' ? `${Math.atan2(matrix.b, matrix.a)}rad` : style.rotate,
  }
}

function copyStyles(target: HTMLElement, source: HTMLElement, properties: string[]) {
  const style = getComputedStyle(source)
  for (const property of properties) target.style.setProperty(property, style.getPropertyValue(property))
}

type CardPose = ReturnType<typeof cardPose>

function facePartPose(part: HTMLElement, card: CardPose) {
  const { left, top, width, height } = part.getBoundingClientRect()
  const position = new DOMMatrix(`rotate(${card.rotate})`).inverse().transformPoint({
    x: left + width / 2 - Number.parseFloat(card.left),
    y: top + height / 2 - Number.parseFloat(card.top),
  })
  const style = getComputedStyle(part)
  const scale = Number.parseFloat(style.scale) || 1
  return {
    left: `${50 + position.x / Number.parseFloat(card.width) * 100}%`,
    top: `${50 + position.y / Number.parseFloat(card.height) * 100}%`,
    width: `${Number.parseFloat(style.width) * scale}px`,
    height: `${Number.parseFloat(style.height) * scale}px`,
  }
}

function positionFacePart(part: HTMLElement, pose: ReturnType<typeof facePartPose>) {
  Object.assign(part.style, pose, {
    position: 'absolute', right: 'auto', bottom: 'auto', margin: 0, scale: 'none', translate: '-50% -50%',
  })
}

function cardFace(card: HTMLElement) {
  const previousFace = card.querySelector<HTMLElement>('.card-transfer__face')
  if (previousFace) return previousFace.cloneNode(true) as HTMLElement

  const face = card.cloneNode(true) as HTMLElement
  const surface = card.closest<HTMLElement>('.register__card') ?? card
  face.className = 'card-transfer__face'
  face.removeAttribute('style')
  face.removeAttribute('data-card-id')
  if (face instanceof HTMLButtonElement) face.disabled = true

  copyStyles(face, surface, ['background', 'border', 'box-shadow'])
  copyStyles(face, card, ['font-size', 'color'])
  for (const selector of ['.program-card__icon', '.program-card__label']) {
    const original = card.querySelector<HTMLElement>(selector)
    const clone = face.querySelector<HTMLElement>(selector)
    if (original && clone) copyStyles(clone, original, ['display', 'opacity', 'font-size'])
  }
  return face
}

export function animateCardTransfer(source: HTMLElement, update: () => void, fromPreview = false) {
  const overlay = source.closest('.game-overlay')
  const cardId = source.dataset.cardId
  if (!overlay || !cardId || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update()
    return
  }

  const selector = `[data-card-id="${CSS.escape(cardId)}"]`
  const currentFlight = overlay.querySelector<HTMLElement>(`.card-transfer${selector}`)
  const preview = fromPreview
    ? overlay.querySelector<HTMLElement>(`.dragged-card[data-moving="true"]${selector}`)
    : null
  const movingCard = preview ?? currentFlight ?? source
  const from = cardPose(movingCard)
  const face = cardFace(movingCard)
  const sourceIcon = movingCard.querySelector<HTMLElement>('.program-card__icon')
  const icon = face.querySelector<HTMLElement>('.program-card__icon')
  const iconFrom = sourceIcon && facePartPose(sourceIcon, from)
  if (icon && iconFrom) positionFacePart(icon, iconFrom)
  const sourceLabel = movingCard.querySelector<HTMLElement>('.program-card__label')
  const label = face.querySelector<HTMLElement>('.program-card__label')
  if (label && sourceLabel && getComputedStyle(sourceLabel).display !== 'none') {
    positionFacePart(label, facePartPose(sourceLabel, from))
    label.style.opacity = getComputedStyle(sourceLabel).opacity
  }
  currentFlight?.getAnimations().forEach((animation) => animation.cancel())

  flushSync(update)

  const destination = [...overlay.querySelectorAll<HTMLButtonElement>(`button${selector}`)]
    .find((card) => !card.closest('[aria-hidden="true"]'))
  if (!destination) return

  const slot = destination.closest('.programming-hand__slot')
  const to = cardPose(destination)
  if (Object.entries(from).every(([key, value]) => value === to[key as keyof typeof to])) return

  const ghost = document.createElement('div')
  ghost.className = destination.className + ' card-transfer'
  ghost.dataset.cardId = cardId
  ghost.inert = true
  ghost.setAttribute('aria-hidden', 'true')
  ghost.append(face)
  overlay.append(ghost)

  const motionStyle = getComputedStyle(overlay)
  const baseDuration = Number.parseFloat(motionStyle.getPropertyValue('--hud-card-motion-duration'))
  const distance = Math.hypot(
    Number.parseFloat(to.left) - Number.parseFloat(from.left),
    Number.parseFloat(to.top) - Number.parseFloat(from.top),
  )
  const duration = baseDuration + Math.min(baseDuration / 2, distance * 0.15)
  const easing = motionStyle.getPropertyValue('--hud-card-motion-ease').trim()
  const flight = ghost.animate([from, to], { duration, easing, fill: 'both' })
  const destinationIcon = destination.querySelector<HTMLElement>('.program-card__icon')
  const iconFlight = icon && iconFrom && destinationIcon
    ? icon.animate([iconFrom, facePartPose(destinationIcon, to)], { duration, easing, fill: 'both' }) : null
  if (label && !slot) label.animate([{ opacity: getComputedStyle(label).opacity }, { opacity: 0 }], {
    duration: duration * 0.6, easing, fill: 'forwards',
  })
  let trackingFrame = 0
  const effect = flight.effect as KeyframeEffect
  if (slot || iconFlight) {
    // Follow a moving hand slot or a changing icon highlight without restarting the flight.
    const trackLanding = () => {
      const landing = slot ? cardPose(destination) : to
      if (slot) effect.setKeyframes([from, landing])
      if (iconFlight && iconFrom && destinationIcon) {
        (iconFlight.effect as KeyframeEffect).setKeyframes([iconFrom, facePartPose(destinationIcon, landing)])
      }
      trackingFrame = requestAnimationFrame(trackLanding)
    }
    trackingFrame = requestAnimationFrame(trackLanding)
  }

  // Keep the pickup face through the flight, then blend into the card in its
  // real stacking position once both are close to the landing pose.
  const blendStart = 0.72
  ghost.animate([{ opacity: 1 }, { opacity: 1, offset: blendStart }, { opacity: 0 }], { duration, fill: 'both' })
  const revealDestination = destination.animate(
    [{ opacity: 0 }, { opacity: 0, offset: blendStart }, { opacity: 1 }],
    { duration, fill: 'both' },
  )
  function finish() {
    cancelAnimationFrame(trackingFrame)
    revealDestination.cancel()
    ghost.remove()
  }
  flight.onfinish = finish
  flight.oncancel = finish
}
