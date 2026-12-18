/*
 * Authors:
 * Nathan Dane - s244832
 * Abid - s252729
 * Eirik Sigurstein - s242338
 * Hanan Choudhary Hadayat- s253866
 * Pratha - s261483
 * Charlie Goddard - s245415
 * Bence Gattyan - s204773
 */

import { useMemo, useRef, type CSSProperties } from 'react'
import type { EnvironmentStepResolved } from '@robo-rally/game-events'
import antennaSprites from './assets/antenna.hbls?raw'
import panelSprites from './assets/pushPanel.hbls?raw'
import laserSprites from './assets/lasers.hbls?raw'
import { useRobotSprite } from '../../shared/robots/robotSprites.tsx'
import gearSprites from './assets/gears.hbls?raw'
import conveyorSprites from './assets/conveyors.hbls?raw'
import rebootSprites from './assets/reboot.hbls?raw'
import energySprites from './assets/energy.hbls?raw'
import {
  BOARD_COMPONENTS,
  BOARD_CONFIG,
  BOARD_RECIPES,
  LASER_BEAM,
} from './boardConfig.ts'
import { tileCentre } from './boardMath.ts'
import {
  PANEL_DURATION_MS,
  PIT_FALL_DURATION_MS,
  PIT_RESPAWN_DURATION_MS,
  orientationAngle,
  ROBOT_MOVE_DURATION_MS,
  ROBOT_TURN_DURATION_MS,
  type DisplayRobot,
} from '../../../domain/game/board/playback.ts'
import { createBoardScene, type BoardScenePiece } from './boardScene.ts'
import type {
  BoardRenderModel,
  BoardTileWalls,
  BoardWallSide,
} from '../../../domain/game/board/boardModel.ts'
import { laserRippleSources } from './laserBeam.ts'
import useBoardInteraction, { type BoardFocus } from './useBoardInteraction.ts'
import CheckpointPiece from './CheckpointPiece.tsx'
import LaserBeamPiece from './LaserBeamPiece.tsx'
import './BoardViewport.css'
export type BoardCelebration = Readonly<{
  robotId: string
  colour: string
  checkpointNumber: number
}>

type BoardViewportProps = Readonly<{
  board: BoardRenderModel
  robots: readonly DisplayRobot[]
  panelStep?: Extract<EnvironmentStepResolved, { kind: 'PUSH_PANELS' }>
  laserStep?: Extract<EnvironmentStepResolved, { beams: unknown }>
  focus?: BoardFocus | null
  celebration?: BoardCelebration | null
  // Energy tiles, as "x,y", whose cube a robot has taken since the board was built.
  takenEnergyCubes?: ReadonlySet<string>
}>

type PieceStyle = CSSProperties &
  Readonly<{
    '--board-piece-angle'?: string
    '--board-piece-x'?: string
    '--board-piece-y'?: string
    '--robot-colour'?: string
    '--robot-move-duration'?: string
    '--robot-move-delay'?: string
    '--robot-move-easing'?: string
    '--robot-turn-duration'?: string
    '--pit-fall-duration'?: string
    '--pit-respawn-duration'?: string
    '--burst-x'?: string
    '--burst-y'?: string
    '--burst-spin'?: string
    '--burst-delay'?: string
    '--burst-colour'?: string
  }>

function holeColour(blend: number): string {
  const percentage = Math.min(1, Math.max(0, blend)) * 100
  return `color-mix(in srgb, var(--board-background) ${100 - percentage}%, var(--board-hole-bottom) ${percentage}%)`
}

function wallJoins(
  side: BoardWallSide,
  walls: BoardTileWalls,
): readonly [boolean, boolean] {
  return side === 'north' || side === 'south'
    ? [walls.west, walls.east]
    : [walls.north, walls.south]
}

function pieceStyle(piece: BoardScenePiece): PieceStyle {
  const style: PieceStyle = {
    left: piece.tileCentre.worldX,
    top: piece.tileCentre.worldY,
    width: BOARD_CONFIG.tile * piece.component.width,
    zIndex: piece.slice.order ?? 0,
    '--board-piece-angle':
      piece.componentName === 'conveyor' && piece.cell.tile === 'conveyor'
        ? `${orientationAngle[piece.cell.direction]}deg`
        : piece.componentName === 'rebootClearance' && piece.cell.clearanceDirection
          ? `${orientationAngle[piece.cell.clearanceDirection] - 90}deg`
          : `${piece.angle ?? 0}deg`,
  }

  if (!piece.slice.wall) return style

  const horizontal =
    piece.slice.wall === 'north' || piece.slice.wall === 'south'
  const pitch = BOARD_CONFIG.tile + BOARD_CONFIG.gap
  const extension = (BOARD_CONFIG.gap + BOARD_CONFIG.edgeWall.width) / 2
  const [joinsStart, joinsEnd] = wallJoins(
    piece.slice.wall,
    piece.cell.walls,
  )
  const length =
    BOARD_CONFIG.tile +
    (Number(joinsStart) + Number(joinsEnd)) * extension
  const shift = (Number(joinsEnd) - Number(joinsStart)) * extension / 2
  const offset = pitch / 2
  style.width = horizontal ? length : BOARD_CONFIG.edgeWall.width
  style.height = horizontal ? BOARD_CONFIG.edgeWall.width : length
  style.borderRadius = BOARD_CONFIG.edgeWall.cornerRadius
  if (horizontal) style.left = piece.tileCentre.worldX + shift
  else style.top = piece.tileCentre.worldY + shift
  if (piece.slice.wall === 'north') style.top = piece.tileCentre.worldY - offset
  if (piece.slice.wall === 'east') style.left = piece.tileCentre.worldX + offset
  if (piece.slice.wall === 'south') style.top = piece.tileCentre.worldY + offset
  if (piece.slice.wall === 'west') style.left = piece.tileCentre.worldX - offset
  return style
}

function PanelRegisters({ registers, angle, active }: Readonly<{
  registers: readonly number[]
  angle: number
  active?: number
}>) {
  // Undo the plate rotation so the numbers always read left to right or top to bottom.
  const spacing = Math.min(18, 48 / registers.length) * (angle > 0 ? -1 : 1)
  return (
    <g className="panel-plate">
      {registers.map((n, i) => (
        <g key={n} transform={`translate(17 ${36 + (i - (registers.length - 1) / 2) * spacing}) rotate(${-angle})`}>
          <rect x="-7" y="-7" width="14" height="14" rx="2" fill="#1c2124" />
          {active === n && <rect x="-6" y="-6" width="12" height="12" rx="2" fill="#e2cc04" />}
          <text textAnchor="middle" y=".35em" fontSize="12" fontWeight="bold" fill={active === n ? '#1c2124' : 'white'}>{n}</text>
        </g>
      ))}
    </g>
  )
}

function BoardPiece({ piece, rebooting, taken, pushingRegister }: Readonly<{
  piece: BoardScenePiece
  pushingRegister?: number
  rebooting?: boolean
  taken?: boolean
}>) {
  const className = [
    'board-piece',
    piece.component.className,
    piece.slice.shadow && 'board-piece--shadow',
  ]
    .filter(Boolean)
    .join(' ')
  const sharedProps = {
    className,
    'data-board-component': piece.componentName,
    'data-board-height': piece.height,
    'data-board-lift-height': piece.liftHeight,
    'data-board-tile-type': piece.cell.tile,
    'data-board-tile': `${piece.cell.x},${piece.cell.y}`,
    'data-board-wall': piece.slice.wall,
    'data-reboot-active': rebooting || undefined,
    'data-energy-taken': taken || undefined,
    style: pieceStyle(piece),
  }

  if (piece.component.asset) {
    const { symbol, viewBox } = piece.component.asset
    const face = symbol === 'pushPanel' && piece.cell.tile === 'pushPanel' ? piece.cell : undefined
    const label = face ? `Push ${face.direction.toLowerCase()} on registers ${face.activeRegisters.join(', ')}`
      : taken ? undefined : piece.componentName === 'rebootClearance'
      ? `Reboot clearance: ${piece.cell.clearanceDirection?.toLowerCase()}`
      : piece.component.label
    return (
      <svg
        {...sharedProps}
        data-panel-pushing={pushingRegister}
        aria-hidden={label ? undefined : true}
        role={label ? 'img' : undefined}
        aria-label={label}
        preserveAspectRatio="xMidYMid meet"
        viewBox={viewBox}
      >
        <use href={`#${symbol}`} />
        {face && face.activeRegisters.length < 5 && (
          <PanelRegisters registers={face.activeRegisters} angle={piece.angle ?? 0} active={pushingRegister} />
        )}
      </svg>
    )
  }

  return (
    <div
      {...sharedProps}
    />
  )
}

const ROBOT_COMPONENTS = [
  'robotLayer1',
  'robotLayer2',
  'robotLayer3',
  'robotLayer4',
  'robotLayer5',
  'robotLayer6',
  'robotLayer7',
  'robotLayer8',
] as const

function RobotPiece({
  board,
  celebrating,
  componentName,
  layer,
  robot,
}: Readonly<{
  board: BoardRenderModel
  celebrating: boolean
  componentName: (typeof ROBOT_COMPONENTS)[number]
  layer: number
  robot: DisplayRobot
}>) {
  const component = BOARD_COMPONENTS[componentName]
  if (!component.asset) throw new Error(`Missing robot sprite ${componentName}`)
  const sprite = useRobotSprite(robot.robotDesignId)
  const componentIndex = ROBOT_COMPONENTS.indexOf(componentName)
  const spriteLayer = sprite.layers[componentIndex]
  if (spriteLayer === undefined) return null
  const centre = tileCentre(robot.position.coordinate, board, BOARD_CONFIG)
  const height = layer / BOARD_CONFIG.parallaxReferenceLayer
  const falling = robot.phase === 'pit-fall'
  const { motion } = robot
  const motionDuration = motion && `${motion.durationMs}ms`
  const style: PieceStyle = {
    left: centre.worldX,
    top: centre.worldY,
    width: BOARD_CONFIG.tile * component.width,
    zIndex: layer === 3 ? 1 : 0,
    '--board-piece-angle': `${robot.angle}deg`,
    '--robot-colour': robot.colour,
    '--robot-move-duration': motionDuration,
    '--robot-move-delay': motion?.delayMs ? `${motion.delayMs}ms` : undefined,
    '--robot-move-easing': motion?.moveEasing,
    '--robot-turn-duration': motion?.turnDurationMs === undefined ? motionDuration : `${motion.turnDurationMs}ms`,
  }

  const piece = (
    <svg
      aria-hidden="true"
      className={`board-piece ${component.className} board-piece--selected-robot board-piece--robot`}
      data-board-component={componentName}
      data-board-height={falling ? height - BOARD_CONFIG.hole.maxDepth : height}
      data-board-lift-height={Math.min(
        height,
        3 / BOARD_CONFIG.parallaxReferenceLayer,
      )}
      data-board-tile={`${robot.position.coordinate.x},${robot.position.coordinate.y}`}
      data-robot-id={robot.robotId}
      data-playback-phase={robot.phase}
      data-celebrating={celebrating || undefined}
      data-robot-design-id={robot.robotDesignId}
      preserveAspectRatio="xMidYMid meet"
      style={style}
      viewBox={sprite.viewBox}
    >
      <g dangerouslySetInnerHTML={{ __html: spriteLayer }} />
    </svg>
  )

  // Keep the clip fixed on the tile while the sprite moves in perspective.
  const { tile } = BOARD_CONFIG
  const clipPath = falling
    ? `xywh(${centre.worldX - tile / 2}px ${centre.worldY - tile / 2}px ${tile}px ${tile}px round var(--board-radius))`
    : undefined
  return <div style={{ clipPath }}>{piece}</div>
}

const BURST_COLOURS = ['#f94144', '#f8961e', '#f9c74f', '#90be6d', '#43aa8b', '#577590']

// Fixed spread, so every render and every test shows the same burst.
const burst: readonly PieceStyle[] = Array.from({ length: 28 }, (_, index) => {
  const angle = (index / 28) * Math.PI * 2
  const distance = 70 + (index % 4) * 28
  return {
    '--burst-x': `${Math.cos(angle) * distance}px`,
    '--burst-y': `${Math.sin(angle) * distance}px`,
    '--burst-spin': `${(index * 47) % 360}deg`,
    '--burst-delay': `${(index % 7) * 0.05}s`,
    '--burst-colour': BURST_COLOURS[index % BURST_COLOURS.length],
  }
})

// The win is shown on the board itself: a glow under the winning robot and confetti from its tile.
function VictoryGlow({ board, robot, colour }: Readonly<{
  board: BoardRenderModel
  robot: DisplayRobot
  colour: string
}>) {
  const centre = tileCentre(robot.position.coordinate, board, BOARD_CONFIG)
  const surfaceHeight = 3 / BOARD_CONFIG.parallaxReferenceLayer
  return (
    <div
      className="board-piece board-victory-glow"
      aria-hidden="true"
      data-board-tile={`${robot.position.coordinate.x},${robot.position.coordinate.y}`}
      data-board-height={surfaceHeight}
      data-board-lift-height={surfaceHeight}
      style={{
        left: centre.worldX,
        top: centre.worldY,
        width: BOARD_CONFIG.tile * 1.6,
        zIndex: 1,
        '--robot-colour': colour,
      } as PieceStyle}
    />
  )
}

function VictoryBurst({ board, robot }: Readonly<{ board: BoardRenderModel; robot: DisplayRobot }>) {
  const centre = tileCentre(robot.position.coordinate, board, BOARD_CONFIG)
  return (
    <div
      className="board-victory-burst"
      aria-hidden="true"
      style={{ left: centre.worldX, top: centre.worldY }}
    >
      {burst.map((style, index) => <span key={index} className="board-victory-burst__piece" style={style} />)}
    </div>
  )
}

// Floats above the winning robot and moves with the board, so it reads as part of the game world.
function VictoryLabel({ board, robot, colour }: Readonly<{
  board: BoardRenderModel
  robot: DisplayRobot
  colour: string
}>) {
  const centre = tileCentre(robot.position.coordinate, board, BOARD_CONFIG)
  return (
    <div
      className="board-victory-label"
      aria-hidden="true"
      style={{
        left: centre.worldX,
        top: centre.worldY - BOARD_CONFIG.tile * 0.7,
        '--robot-colour': colour,
      } as PieceStyle}
    >
      Winner!
    </div>
  )
}

const NO_TAKEN_CUBES: ReadonlySet<string> = new Set()

function BoardViewport({ board, robots, panelStep, laserStep, focus = null, celebration = null, takenEnergyCubes = NO_TAKEN_CUBES }: BoardViewportProps) {
  const robotLasers = laserStep?.kind === 'ROBOT_LASERS'
  const beamLayer = robotLasers ? LASER_BEAM.robot.layer : LASER_BEAM.layer
  const viewportRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const scene = useMemo(
    () =>
      createBoardScene(
        board,
        BOARD_CONFIG,
        BOARD_COMPONENTS,
        BOARD_RECIPES,
      ),
    [board],
  )
  const beams = laserStep?.beams
  const rippleSources = useMemo(() => beams && laserRippleSources(beams), [beams])
  useBoardInteraction({ canvasRef, focus, rippleSources, robots, scene, viewportRef })
  const checkpointTiles = scene.tiles.filter((tile) => tile.cell.checkpointNumber !== undefined)
  const fallingInto = new Set(robots.flatMap((robot) => robot.phase === 'pit-fall'
    ? [`${robot.position.coordinate.x},${robot.position.coordinate.y}`] : []))
  // Only the robot that is rebooting has this phase, so only its reboot tile spins.
  const rebootingAt = new Set(robots.flatMap((robot) => robot.phase === 'pit-respawn'
    ? [`${robot.position.coordinate.x},${robot.position.coordinate.y}`] : []))
  const pushingAt = panelStep && new Map(panelStep.panels.map(({ x, y }) => [`${x},${y}`, panelStep.registerIndex + 1]))
  const winningRobot = celebration && robots.find((robot) => robot.robotId === celebration.robotId)
  const topLayer = scene.planes.length - 1

  return (
    <main
      ref={viewportRef}
      className="board-viewport"
      aria-label="Game board"
      style={{
        '--robot-move-duration': `${ROBOT_MOVE_DURATION_MS}ms`,
        '--robot-turn-duration': `${ROBOT_TURN_DURATION_MS}ms`,
        '--panel-duration': `${PANEL_DURATION_MS}ms`,
        '--pit-fall-duration': `${PIT_FALL_DURATION_MS}ms`,
        '--pit-respawn-duration': `${PIT_RESPAWN_DURATION_MS}ms`,
      } as PieceStyle}
    >
      <div
        ref={canvasRef}
        className="board-canvas"
        data-board-columns={board.columns}
        data-board-rows={board.rows}
      >
        <div
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: `${panelSprites}${laserSprites}${antennaSprites}${conveyorSprites}${gearSprites}${rebootSprites}${energySprites}` }}
        />
        {scene.planes.map((pieces, layer) => {
          const robotComponent = ROBOT_COMPONENTS[layer - 3]
          return (
            <div
              className="board-plane"
              data-board-layer={layer}
              key={layer}
              style={{ zIndex: layer }}
            >
              {pieces.map((piece) => (
                <BoardPiece
                  key={piece.key}
                  piece={piece}
                  pushingRegister={pushingAt?.get(`${piece.cell.x},${piece.cell.y}`)}
                  rebooting={piece.componentName !== 'rebootClearance' &&
                    piece.componentName.startsWith('reboot') && rebootingAt.has(`${piece.cell.x},${piece.cell.y}`)}
                  taken={piece.componentName.startsWith('energyCube') &&
                    takenEnergyCubes.has(`${piece.cell.x},${piece.cell.y}`)}
                />
              ))}
              {layer === beamLayer && beams?.map((beam) => (
                <LaserBeamPiece board={board} beam={beam} robotLaser={robotLasers} key={`${beam.origin.x},${beam.origin.y}`} />
              ))}
              {checkpointTiles.map((tile) => (
                <CheckpointPiece
                  key={`${tile.cell.x},${tile.cell.y}`}
                  tile={tile}
                  layer={layer}
                  claimedColour={celebration && tile.cell.checkpointNumber === celebration.checkpointNumber
                    ? celebration.colour : undefined}
                />
              ))}
              {layer === 3 && winningRobot && celebration && (
                <VictoryGlow board={board} robot={winningRobot} colour={celebration.colour} />
              )}
              {robotComponent && robots.map((robot) => (
                <RobotPiece
                  board={board}
                  celebrating={robot.robotId === celebration?.robotId}
                  componentName={robotComponent}
                  key={`${robot.robotId}:${robotComponent}`}
                  layer={layer}
                  robot={robot}
                />
              ))}
              {layer === 0 &&
                scene.holes.map((hole) => (
                  <div
                    className="board-piece board-piece--hole"
                    data-board-height="0"
                    data-board-tile-type="hole"
                    data-board-tile={`${hole.cell.x},${hole.cell.y}`}
                    data-pit-active={fallingInto.has(`${hole.cell.x},${hole.cell.y}`) || undefined}
                    key={hole.key}
                    style={{
                      background: holeColour(BOARD_CONFIG.hole.colourOffset),
                      left: hole.tileCentre.worldX,
                      top: hole.tileCentre.worldY,
                      width: BOARD_CONFIG.tile,
                      zIndex: 1,
                    }}
                  >
                    {hole.depths.map((depth, index) => (
                      <div
                        className="board-hole-depth"
                        data-board-height={depth.height}
                        data-board-tile={`${hole.cell.x},${hole.cell.y}`}
                        key={index}
                        style={{ background: holeColour(depth.blend) }}
                      />
                    ))}
                  </div>
                ))}
              {layer === topLayer && winningRobot && celebration && (
                <>
                  <VictoryBurst board={board} robot={winningRobot} />
                  <VictoryLabel board={board} robot={winningRobot} colour={celebration.colour} />
                </>
              )}
            </div>
          )
        })}
      </div>
    </main>
  )
}

export default BoardViewport
