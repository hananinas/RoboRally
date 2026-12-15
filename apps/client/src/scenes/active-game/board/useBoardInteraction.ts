import { useLayoutEffect, useRef, type RefObject } from 'react'
import { BOARD_CONFIG } from './boardConfig.ts'
import {
  approach,
  cellAtPoint,
  clamp,
  liftedDepth,
  parallaxOffset,
  planeParallax,
  rippleHeight,
  surfaceEffect,
  zoomAround,
  type Camera,
  type Ripple,
  type ScreenPoint,
} from './boardMath.ts'
import type { BoardScene } from './boardScene.ts'
import type { DisplayRobot } from './robotPlayback.ts'

// A tile the camera should glide to, once per new tile.
export type BoardFocus = Readonly<{ x: number; y: number }>

type BoardInteractionOptions = Readonly<{
  canvasRef: RefObject<HTMLDivElement | null>
  focus?: BoardFocus | null
  robots: readonly DisplayRobot[]
  scene: BoardScene
  viewportRef: RefObject<HTMLElement | null>
}>

type MutableCamera = {
  x: number
  y: number
  zoom: number
}

type RuntimePart = {
  boardPosition?: {
    worldX: number
    worldY: number
  }
  element: HTMLElement
  height: number
  liftHeight: number
  // Set when the part sits at the height of the plane holding it. The plane then carries
  // its parallax and the part only needs the extra lift from hover and ripples.
  plane: RuntimePlane | null
  scalable: boolean
}

type RuntimePlane = {
  element: HTMLElement
  height: number
  // Last transform applied, so an unchanged camera does not touch the DOM.
  scale: number
  x: number
  y: number
}

type RuntimeTile = {
  // Whether hover or a ripple lifted this tile in the previous frame.
  lifted: boolean
  cell: BoardScene['tiles'][number]['cell']
  hole: boolean
  hover: number
  hoverTarget: number
  parts: RuntimePart[]
  tileCentre: BoardScene['tiles'][number]['tileCentre']
}

// Below these a tile is visually at rest, which keeps far ripple tails from costing writes.
const REST_HEIGHT_EPSILON = 1e-3
const REST_SCALE_EPSILON = 1e-4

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
  tile: RuntimeTile | null
}

export default function useBoardInteraction({
  canvasRef,
  focus = null,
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
  // Primitive deps, so a new focus object for the same tile does not glide again.
  const focusX = focus?.x
  const focusY = focus?.y

  useLayoutEffect(() => {
    const currentView = viewportRef.current
    const currentCanvas = canvasRef.current
    if (!currentView || !currentCanvas) return
    const view: HTMLElement = currentView
    const canvas: HTMLDivElement = currentCanvas

    const planes = new Map<string, RuntimePlane>()
    for (const element of view.querySelectorAll<HTMLElement>('.board-plane')) {
      const layer = element.dataset.boardLayer
      if (layer === undefined) continue
      planes.set(layer, {
        element,
        height: Number(layer) / BOARD_CONFIG.parallaxReferenceLayer,
        scale: Number.NaN,
        x: Number.NaN,
        y: Number.NaN,
      })
    }

    const partsByTile = new Map<string, RuntimePart[]>()
    for (const element of view.querySelectorAll<HTMLElement>(
      '[data-board-height][data-board-tile]',
    )) {
      const key = element.dataset.boardTile
      if (!key) continue
      const height = Number(element.dataset.boardHeight)
      const liftHeight = Number(element.dataset.boardLiftHeight ?? height)
      const plane = planes.get(element.parentElement?.dataset.boardLayer ?? '') ?? null
      const part: RuntimePart = {
        ...(element.classList.contains('board-piece--test-tank')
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
        plane: plane && height > 0 && Math.abs(height - plane.height) < 1e-9 ? plane : null,
        scalable: element.dataset.boardWall === undefined,
      }
      const parts = partsByTile.get(key)
      if (parts) parts.push(part)
      else partsByTile.set(key, [part])
    }

    const runtimeTiles: RuntimeTile[] = scene.tiles.map((tile) => ({
      lifted: false,
      cell: tile.cell,
      hole: tile.hole,
      hover: 0,
      hoverTarget: 0,
      parts: partsByTile.get(`${tile.cell.x},${tile.cell.y}`) ?? [],
      tileCentre: tile.tileCentre,
    }))
    const camera = cameraRef.current
    const ripples: Ripple[] = []
    let viewport = view.getBoundingClientRect()
    let drag: DragState | null = null
    let hoveredTile: RuntimeTile | null = null
    let pointer: ScreenPoint | null = null
    let frameId = 0
    let previousFrame: number | null = null
    let glide: CameraGlide | null = null
    function render(now: number) {
      canvas.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`

      // Every piece on a plane has the plane's height, so one transform per plane
      // replaces the base parallax of each of its pieces.
      let cameraChanged = false
      for (const plane of planes.values()) {
        const { x, y, scale } = planeParallax(plane.height, camera, viewport, BOARD_CONFIG)
        if (plane.x === x && plane.y === y && plane.scale === scale) continue
        cameraChanged = true
        plane.x = x
        plane.y = y
        plane.scale = scale
        plane.element.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
      }

      for (const tile of runtimeTiles) {
        const wave = tile.hole
          ? 0
          : rippleHeight(tile.cell, ripples, now, BOARD_CONFIG.ripple)
        const effect = surfaceEffect(tile.hover, wave, BOARD_CONFIG)
        const lifted =
          Math.abs(effect.height - 1) > REST_HEIGHT_EPSILON ||
          Math.abs(effect.scale - 1) > REST_SCALE_EPSILON
        // A tile at rest has nothing to write, unless it still holds its last lift or a
        // part that is not on a plane needs the new camera.
        if (!lifted && !tile.lifted && !cameraChanged) continue
        const settling = !lifted && tile.lifted
        tile.lifted = lifted
        const height = lifted ? effect.height : 1
        const scale = lifted ? effect.scale : 1
        for (const part of tile.parts) {
          if (part.height === 0) continue
          if (!lifted && !settling && part.plane) continue
          const offset = parallaxOffset(
            part.boardPosition ?? tile.tileCentre,
            camera,
            viewport,
            BOARD_CONFIG,
          )
          // The plane's own scale also scales the lift, so divide it back out.
          const depth = part.plane
            ? (part.liftHeight * (height - 1)) / part.plane.scale
            : liftedDepth(part.height, part.liftHeight, height)
          part.element.style.setProperty(
            '--board-piece-x',
            `${offset.x * depth}px`,
          )
          part.element.style.setProperty(
            '--board-piece-y',
            `${offset.y * depth}px`,
          )
          part.element.style.setProperty(
            '--board-piece-scale',
            `${part.scalable ? scale : 1}`,
          )
        }
      }
    }

    function requestFrame() {
      if (frameId === 0) {
        frameId = requestAnimationFrame(animate)
      }
    }

    function updateHover(delta: number): boolean {
      const step =
        BOARD_CONFIG.hoverDuration === 0
          ? 1
          : delta / BOARD_CONFIG.hoverDuration
      let active = false

      for (const tile of runtimeTiles) {
        tile.hover = approach(tile.hover, tile.hoverTarget, step)
        if (tile.hover !== tile.hoverTarget) active = true
      }

      return active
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
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        Object.assign(camera, to)
        glide = null
      } else {
        glide = { from: { ...camera }, to, startedAt: null }
      }
      requestFrame()
    }

    function animate(now: number) {
      frameId = 0
      const delta =
        previousFrame === null
          ? 0
          : Math.min(0.05, (now - previousFrame) / 1000)
      previousFrame = now
      const hoverActive = updateHover(delta)
      const glideActive = updateGlide(now)
      const lifetime = BOARD_CONFIG.ripple.lifetime * 1000

      for (let index = ripples.length - 1; index >= 0; index -= 1) {
        if (now - ripples[index].startedAt >= lifetime) {
          ripples.splice(index, 1)
        }
      }

      render(now)
      if (hoverActive || glideActive || ripples.length > 0) requestFrame()
      else previousFrame = null
    }

    function centredPoint(clientX: number, clientY: number): ScreenPoint {
      return {
        x: clientX - viewport.left - viewport.width / 2,
        y: clientY - viewport.top - viewport.height / 2,
      }
    }

    function tileAtClient(point: ScreenPoint): RuntimeTile | null {
      if (
        point.x < viewport.left ||
        point.x >= viewport.right ||
        point.y < viewport.top ||
        point.y >= viewport.bottom
      ) {
        return null
      }

      const cell = cellAtPoint(
        centredPoint(point.x, point.y),
        camera,
        {
          columns: Number(canvas.dataset.boardColumns),
          rows: Number(canvas.dataset.boardRows),
        },
        BOARD_CONFIG,
      )
      if (!cell) return null
      return runtimeTiles[cell.y * Number(canvas.dataset.boardColumns) + cell.x]
    }

    function setHover(tile: RuntimeTile | null) {
      const next = tile && !tile.hole ? tile : null
      if (hoveredTile === next) return
      if (hoveredTile) hoveredTile.hoverTarget = 0
      hoveredTile = next
      if (hoveredTile) hoveredTile.hoverTarget = 1
      requestFrame()
    }

    function refreshHover() {
      setHover(pointer && !drag?.moved ? tileAtClient(pointer) : null)
    }

    function rememberPointer(event: PointerEvent) {
      pointer =
        event.pointerType === 'touch'
          ? null
          : { x: event.clientX, y: event.clientY }
    }

    function startRipple(tile: RuntimeTile) {
      ripples.push({
        x: tile.cell.x,
        y: tile.cell.y,
        startedAt: performance.now(),
      })
      requestFrame()
    }

    function finishDrag(event: PointerEvent | null, cancelled: boolean) {
      if (!drag || (event && event.pointerId !== drag.id)) return
      const press = drag
      drag = null
      view.classList.remove('board-viewport--dragging')
      if (view.hasPointerCapture(press.id)) {
        view.releasePointerCapture(press.id)
      }
      if (cancelled || !event) pointer = null
      else rememberPointer(event)
      refreshHover()

      if (
        !cancelled &&
        event &&
        !press.moved &&
        press.tile &&
        Math.hypot(
          event.clientX - press.start.x,
          event.clientY - press.start.y,
        ) <= BOARD_CONFIG.camera.dragThreshold
      ) {
        startRipple(press.tile)
      }
    }

    function onPointerDown(event: PointerEvent) {
      if (event.button !== 0 || !event.isPrimary || drag) return
      event.preventDefault()
      rememberPointer(event)
      drag = {
        camera: { ...camera },
        id: event.pointerId,
        moved: false,
        start: { x: event.clientX, y: event.clientY },
        tile: tileAtClient({ x: event.clientX, y: event.clientY }),
      }
      view.setPointerCapture(event.pointerId)
      refreshHover()
    }

    function onPointerMove(event: PointerEvent) {
      if (!event.isPrimary) return
      rememberPointer(event)
      if (drag && drag.id === event.pointerId) {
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
      refreshHover()
    }

    function onPointerCancel(event: PointerEvent) {
      finishDrag(event, true)
    }

    function onPointerUp(event: PointerEvent) {
      finishDrag(event, false)
    }

    function onPointerLeave() {
      pointer = null
      refreshHover()
    }

    function onWheel(event: WheelEvent) {
      event.preventDefault()
      if (drag) return
      glide = null
      pointer = { x: event.clientX, y: event.clientY }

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
      refreshHover()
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

      finishDrag(null, true)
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
      refreshHover()
      requestFrame()
    }

    function onBlur() {
      finishDrag(null, true)
      pointer = null
      refreshHover()
    }

    function onResize() {
      viewport = view.getBoundingClientRect()
      requestFrame()
    }

    const resizeObserver = new ResizeObserver(onResize)
    view.addEventListener('pointerdown', onPointerDown)
    view.addEventListener('pointermove', onPointerMove)
    view.addEventListener('pointerup', onPointerUp)
    view.addEventListener('pointercancel', onPointerCancel)
    view.addEventListener('lostpointercapture', onPointerCancel)
    view.addEventListener('pointerleave', onPointerLeave)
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
      view.removeEventListener('pointerup', onPointerUp)
      view.removeEventListener('pointercancel', onPointerCancel)
      view.removeEventListener('lostpointercapture', onPointerCancel)
      view.removeEventListener('pointerleave', onPointerLeave)
      view.removeEventListener('wheel', onWheel)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [canvasRef, focusX, focusY, robots, scene, viewportRef])
}
