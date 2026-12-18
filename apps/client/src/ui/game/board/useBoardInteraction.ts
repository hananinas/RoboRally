/*
 * Authors:
 * Nathan Dane - s244832
 * Abid - s252729
 * Eirik Sigurstein - s242338
 */

import { useLayoutEffect, useRef, type RefObject } from 'react'
import { BOARD_CONFIG } from './boardConfig.ts'
import {
  clamp,
  liftedDepth,
  parallaxOffset,
  rippleHeight,
  zoomAround,
  type Camera,
  type Ripple,
  type RippleSource,
  type ScreenPoint,
} from './boardMath.ts'
import type { BoardScene } from './boardScene.ts'
import type { DisplayRobot } from '../../../domain/game/board/playback.ts'

// A tile the camera should glide to, once per new tile.
export type BoardFocus = Readonly<{ x: number; y: number }>

type BoardInteractionOptions = Readonly<{
  canvasRef: RefObject<HTMLDivElement | null>
  focus?: BoardFocus | null
  rippleSources?: readonly RippleSource[]
  robots: readonly DisplayRobot[]
  scene: BoardScene
  viewportRef: RefObject<HTMLElement | null>
}>

type MutableCamera = {
  x: number
  y: number
  zoom: number
}

type RuntimePart = Readonly<{
  boardPosition?: {
    worldX: number
    worldY: number
  }
  element: HTMLElement
  height: number
  liftHeight: number
}>

type RuntimeTile = {
  cell: BoardScene['tiles'][number]['cell']
  hole: boolean
  parts: RuntimePart[]
  tileCentre: BoardScene['tiles'][number]['tileCentre']
}

type CameraGlide = {
  from: Camera
  to: Camera
  startedAt: number | null
}

const FOCUS_ZOOM = 1.4
const FOCUS_DURATION_MS = 1200

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
}

type DragState = {
  camera: Camera
  id: number
  moved: boolean
  start: ScreenPoint
}

export default function useBoardInteraction({
  canvasRef,
  focus = null,
  rippleSources,
  robots,
  scene,
  viewportRef,
}: BoardInteractionOptions): void {
  const cameraRef = useRef<MutableCamera>({
    x: 0,
    y: 0,
    zoom: clamp(
      1,
      BOARD_CONFIG.camera.minZoom,
      BOARD_CONFIG.camera.maxZoom,
    ),
  })
  const appliedFocusRef = useRef<BoardFocus | null>(null)
  const rippleStateRef = useRef<{
    scene: BoardScene
    ripples: Ripple[]
    activePits: Set<string>
    sources?: readonly RippleSource[]
  } | null>(null)
  // Primitive deps, so a new focus object for the same tile does not glide again.
  const focusX = focus?.x
  const focusY = focus?.y

  useLayoutEffect(() => {
    const currentView = viewportRef.current
    const currentCanvas = canvasRef.current
    if (!currentView || !currentCanvas) return
    const view: HTMLElement = currentView
    const canvas: HTMLDivElement = currentCanvas

    const partsByTile = new Map<string, RuntimePart[]>()
    for (const element of view.querySelectorAll<HTMLElement>(
      '[data-board-height][data-board-tile]',
    )) {
      const key = element.dataset.boardTile
      if (!key) continue
      const height = Number(element.dataset.boardHeight)
      const liftHeight = Number(element.dataset.boardLiftHeight ?? height)
      const part = {
        ...(element.classList.contains('board-piece--robot')
          ? {
              boardPosition: {
                worldX: Number.parseFloat(element.style.left),
                worldY: Number.parseFloat(element.style.top),
              },
            }
          : {}),
        element,
        height,
        liftHeight,
      }
      const parts = partsByTile.get(key)
      if (parts) parts.push(part)
      else partsByTile.set(key, [part])
    }

    const runtimeTiles: RuntimeTile[] = scene.tiles.map((tile) => ({
      cell: tile.cell,
      hole: tile.hole,
      parts: partsByTile.get(`${tile.cell.x},${tile.cell.y}`) ?? [],
      tileCentre: tile.tileCentre,
    }))
    const camera = cameraRef.current
    const rippleState = rippleStateRef.current?.scene === scene
      ? rippleStateRef.current : { scene, ripples: [], activePits: new Set<string>() }
    rippleStateRef.current = rippleState
    const { activePits, ripples } = rippleState
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // The fall ends at the pit even when the robot is waiting for a reboot choice.
    for (const { cell, key } of scene.holes) {
      const { x, y } = cell
      const parts = partsByTile.get(`${x},${y}`)
      const hole = parts?.find(({ element }) => element.dataset.boardTileType === 'hole')?.element
      if (!hole) continue
      if (hole.dataset.pitActive) {
        activePits.add(key)
      } else if (activePits.delete(key) && !reducedMotion) {
        hole.animate([{ '--board-hole-bottom': '#ff6200' }, {}], 600)
        ripples.push({ x, y, startedAt: performance.now() })
      }
    }

    if (rippleState.sources !== rippleSources) {
      rippleState.sources = rippleSources
      if (rippleSources && !reducedMotion) {
        const startedAt = performance.now()
        ripples.push(...rippleSources.map((source) => ({ ...source, startedAt })))
      }
    }
    let viewport = view.getBoundingClientRect()
    let drag: DragState | null = null
    let frameId = 0
    let glide: CameraGlide | null = null
    function render(now: number) {
      canvas.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`

      for (const tile of runtimeTiles) {
        const wave = tile.hole
          ? 0
          : rippleHeight(tile.cell, ripples, now, BOARD_CONFIG.ripple)
        const height = Math.max(BOARD_CONFIG.minimumHeight, 1 + wave)
        for (const part of tile.parts) {
          if (part.height === 0) continue
          const offset = parallaxOffset(
            part.boardPosition ?? tile.tileCentre,
            camera,
            viewport,
            BOARD_CONFIG,
          )
          const depth = liftedDepth(part.height, part.liftHeight, height)
          part.element.style.setProperty(
            '--board-piece-x',
            `${offset.x * depth}px`,
          )
          part.element.style.setProperty(
            '--board-piece-y',
            `${offset.y * depth}px`,
          )
        }
      }
    }

    function requestFrame() {
      if (frameId === 0) {
        frameId = requestAnimationFrame(animate)
      }
    }

    function updateGlide(now: number): boolean {
      if (!glide) return false
      glide.startedAt ??= now
      const progress = Math.min(1, (now - glide.startedAt) / FOCUS_DURATION_MS)
      const eased = easeInOut(progress)
      camera.x = glide.from.x + (glide.to.x - glide.from.x) * eased
      camera.y = glide.from.y + (glide.to.y - glide.from.y) * eased
      camera.zoom = glide.from.zoom + (glide.to.zoom - glide.from.zoom) * eased
      if (progress < 1) return true
      glide = null
      return false
    }

    function glideTo(x: number, y: number) {
      const tile = runtimeTiles.find(({ cell }) => cell.x === x && cell.y === y)
      if (!tile) return
      const zoom = clamp(
        Math.max(camera.zoom, FOCUS_ZOOM),
        BOARD_CONFIG.camera.minZoom,
        BOARD_CONFIG.camera.maxZoom,
      )
      const to = { x: -tile.tileCentre.worldX * zoom, y: -tile.tileCentre.worldY * zoom, zoom }
      if (reducedMotion) {
        Object.assign(camera, to)
        glide = null
      } else {
        glide = { from: { ...camera }, to, startedAt: null }
      }
      requestFrame()
    }

    function animate(now: number) {
      frameId = 0
      const glideActive = updateGlide(now)
      const lifetime = BOARD_CONFIG.ripple.lifetime * 1000

      for (let index = ripples.length - 1; index >= 0; index -= 1) {
        if (now - ripples[index].startedAt >= lifetime) {
          ripples.splice(index, 1)
        }
      }

      render(now)
      if (glideActive || ripples.length > 0) requestFrame()
    }

    function centredPoint(clientX: number, clientY: number): ScreenPoint {
      return {
        x: clientX - viewport.left - viewport.width / 2,
        y: clientY - viewport.top - viewport.height / 2,
      }
    }

    function finishDrag(event?: PointerEvent) {
      if (!drag || (event && event.pointerId !== drag.id)) return
      const { id } = drag
      drag = null
      view.classList.remove('board-viewport--dragging')
      if (view.hasPointerCapture(id)) view.releasePointerCapture(id)
    }

    function onPointerDown(event: PointerEvent) {
      if (event.button !== 0 || !event.isPrimary || drag) return
      event.preventDefault()
      drag = {
        camera: { ...camera },
        id: event.pointerId,
        moved: false,
        start: { x: event.clientX, y: event.clientY },
      }
      view.setPointerCapture(event.pointerId)
    }

    function onPointerMove(event: PointerEvent) {
      if (!event.isPrimary || !drag || drag.id !== event.pointerId) return
      const x = event.clientX - drag.start.x
      const y = event.clientY - drag.start.y
      if (Math.hypot(x, y) > BOARD_CONFIG.camera.dragThreshold) {
        drag.moved = true
      }
      if (drag.moved) {
        glide = null
        camera.x = drag.camera.x + x
        camera.y = drag.camera.y + y
        view.classList.add('board-viewport--dragging')
        requestFrame()
      }
    }

    function onWheel(event: WheelEvent) {
      event.preventDefault()
      if (drag) return
      glide = null

      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? viewport.height
            : 1
      const zoom = clamp(
        camera.zoom *
          Math.exp(
            -event.deltaY * unit * BOARD_CONFIG.camera.wheelSensitivity,
          ),
        BOARD_CONFIG.camera.minZoom,
        BOARD_CONFIG.camera.maxZoom,
      )
      Object.assign(
        camera,
        zoomAround(centredPoint(event.clientX, event.clientY), camera, zoom),
      )
      requestFrame()
    }

    function onKeyDown(event: KeyboardEvent) {
      if (
        event.key.toLowerCase() !== 'r' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return
      }
      if (
        event.target instanceof HTMLElement &&
        event.target.matches('input, textarea, select, [contenteditable]')
      ) {
        return
      }

      finishDrag()
      glide = null
      Object.assign(camera, {
        x: 0,
        y: 0,
        zoom: clamp(
          1,
          BOARD_CONFIG.camera.minZoom,
          BOARD_CONFIG.camera.maxZoom,
        ),
      })
      requestFrame()
    }

    function onBlur() {
      finishDrag()
    }

    function onResize() {
      viewport = view.getBoundingClientRect()
      requestFrame()
    }

    const resizeObserver = new ResizeObserver(onResize)
    view.addEventListener('pointerdown', onPointerDown)
    view.addEventListener('pointermove', onPointerMove)
    view.addEventListener('pointerup', finishDrag)
    view.addEventListener('pointercancel', finishDrag)
    view.addEventListener('lostpointercapture', finishDrag)
    view.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('blur', onBlur)
    window.addEventListener('keydown', onKeyDown)
    resizeObserver.observe(view)
    const applied = appliedFocusRef.current
    if (
      focusX !== undefined && focusY !== undefined &&
      (applied?.x !== focusX || applied.y !== focusY)
    ) {
      appliedFocusRef.current = { x: focusX, y: focusY }
      glideTo(focusX, focusY)
    }
    requestFrame()

    return () => {
      if (frameId !== 0) cancelAnimationFrame(frameId)
      resizeObserver.disconnect()
      view.classList.remove('board-viewport--dragging')
      view.removeEventListener('pointerdown', onPointerDown)
      view.removeEventListener('pointermove', onPointerMove)
      view.removeEventListener('pointerup', finishDrag)
      view.removeEventListener('pointercancel', finishDrag)
      view.removeEventListener('lostpointercapture', finishDrag)
      view.removeEventListener('wheel', onWheel)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [canvasRef, focusX, focusY, rippleSources, robots, scene, viewportRef])
}
