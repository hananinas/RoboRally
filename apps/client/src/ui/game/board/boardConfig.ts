/*
 * Authors:
 * Nathan Dane - s244832
 * Abid - s252729
 * Eirik Sigurstein - s242338
 * Charlie Goddard - s245415
 * Bence Gattyan - s204773
 */

import type {
  BoardComponentName,
  BoardRecipeName,
  BoardRenderConfig,
  BoardTileRecipe,
  BoardVisualComponent,
} from '../../../domain/game/board/boardModel.ts'
import { validateBoardRendering } from '../../../domain/game/board/boardModel.ts'

export const BOARD_CONFIG: BoardRenderConfig = {
  tile: 72,
  gap: 6,
  edgeWall: {
    width: 12,
    cornerRadius: 5,
  },
  parallax: 0.07,
  aboveGroundLayers: 13,
  parallaxReferenceLayer: 2,
  minimumHeight: 0.12,
  hole: {
    layers: 8,
    maxDepth: 16,
    colourOffset: 0.4,
  },
  ripple: {
    amplitude: 20,
    speed: 20,
    frequency: 1,
    distanceFalloff: 0.8,
    trailFalloff: 0.55,
    lifetime: 2.3,
  },
  camera: {
    minZoom: 0.3,
    maxZoom: 4,
    wheelSensitivity: 0.001,
    dragThreshold: 4,
  },
}

function sprite(symbol: string, viewBox: string, width: number): BoardVisualComponent {
  return { asset: { symbol, viewBox }, className: 'board-piece--asset', width }
}

export const BOARD_COMPONENTS: Readonly<
  Record<BoardComponentName, BoardVisualComponent>
> = {
  antenna1: sprite('antenna1', '0 0 84 84', 7 / 6),
  antenna2: sprite('antenna2', '0 0 84 84', 7 / 6),
  antenna3: sprite('antenna3', '0 0 84 84', 7 / 6),
  antenna4: sprite('antenna4', '0 0 84 84', 7 / 6),
  antenna5: sprite('antenna5', '0 0 84 84', 7 / 6),
  antenna6: sprite('antenna6', '0 0 84 84', 7 / 6),
  antenna7: sprite('antenna7', '0 0 84 84', 7 / 6),
  antenna8: sprite('antenna8', '0 0 84 84', 7 / 6),
  antenna9: sprite('antenna9', '0 0 84 84', 7 / 6),
  antenna10: { ...sprite('antenna10', '0 0 84 84', 7 / 6), label: 'Priority antenna' },
  gear1: sprite('gear1', '0 0 84 84', 7 / 6),
  gear2: sprite('gear2', '0 0 84 84', 7 / 6),
  gear3: sprite('gear3', '0 0 84 84', 7 / 6),
  gear4: sprite('gear4', '0 0 84 84', 7 / 6),
  gear5: sprite('gear5', '0 0 84 84', 7 / 6),
  gear6: sprite('gear6', '0 0 84 84', 7 / 6),
  gear7: sprite('gear7', '0 0 84 84', 7 / 6),
  gearClockwise: {
    ...sprite('gearClockwise', '0 0 84 84', 7 / 6),
    className: 'board-piece--asset board-piece--gear-clockwise',
    label: 'Green gear: turn right',
  },
  gearCounterclockwise: {
    ...sprite('gearCounterclockwise', '0 0 84 84', 7 / 6),
    className: 'board-piece--asset board-piece--gear-counterclockwise',
    label: 'Red gear: turn left',
  },
  reboot1: sprite('reboot1', '0 0 84 84', 7 / 6),
  reboot2: sprite('reboot2', '0 0 84 84', 7 / 6),
  reboot3: sprite('reboot3', '0 0 84 84', 7 / 6),
  reboot4: { ...sprite('reboot4', '0 0 84 84', 7 / 6), label: 'Reboot tile' },
  rebootClearance: sprite('rebootClearance', '0 0 84 84', 7 / 6),
  energy1: sprite('energy1', '0 0 84 84', 7 / 6),
  energy2: sprite('energy2', '0 0 84 84', 7 / 6),
  energy3: sprite('energy3', '0 0 84 84', 7 / 6),
  energy4: sprite('energy4', '0 0 84 84', 7 / 6),
  energy5: sprite('energy5', '0 0 84 84', 7 / 6),
  energy6: { ...sprite('energy6', '0 0 84 84', 7 / 6), label: 'Energy tile' },
  energy7: sprite('energy7', '0 0 84 84', 7 / 6),
  energyCube1: sprite('energyCube1', '0 0 84 84', 7 / 6),
  energyCube2: sprite('energyCube2', '0 0 84 84', 7 / 6),
  energyCube3: sprite('energyCube3', '0 0 84 84', 7 / 6),
  energyCube4: { ...sprite('energyCube4', '0 0 84 84', 7 / 6), label: 'Energy cube' },
  ground: { className: 'board-piece--ground', width: 1 },
  surface: { className: 'board-piece--surface', width: 1 },
  wallBlack: { className: 'board-piece--wall-black', width: 0.6 },
  wallYellow: { className: 'board-piece--wall-yellow', width: 0.6 },
  wallEdgeBlack: {
    className: 'board-piece--wall-edge board-piece--wall-edge-black',
    width: 1,
  },
  wallEdgeYellow: {
    className: 'board-piece--wall-edge board-piece--wall-edge-yellow',
    width: 1,
  },
  pushPanelCap: sprite('pushPanelCap', '0 0 72 72', 1),
  pushPanelShoulder: sprite('pushPanelShoulder', '0 0 72 72', 1),
  pushPanelCentre: sprite('pushPanelCentre', '0 0 72 72', 1),
  pushPanel: sprite('pushPanel', '0 0 72 72', 1),
  laser1: sprite('laser1', '0 0 72 72', 0.82),
  laser3: sprite('laser3', '0 0 72 72', 0.82),
  robotLayer1: sprite('robotLayer1', '0 0 57 87', 0.65),
  robotLayer2: sprite('robotLayer2', '0 0 57 87', 0.65),
  robotLayer3: sprite('robotLayer3', '0 0 57 87', 0.65),
  robotLayer4: sprite('robotLayer4', '0 0 57 87', 0.65),
  robotLayer5: sprite('robotLayer5', '0 0 57 87', 0.65), 
  robotLayer6: sprite('robotLayer6', '0 0 57 87', 0.65),
  robotLayer7: sprite('robotLayer7', '0 0 57 87', 0.65),
  robotLayer8: sprite('robotLayer8', '0 0 57 87', 0.65),

  conveyor:{
    asset: {
      symbol: 'conveyor-1-straight',
      viewBox: '0 0 72 72',
    },
    className: 'board-piece--asset',
    width: 1,
  }, 
}

const EMPTY_SLICES = [
  { layer: 0, component: 'ground', shadow: true },
  { layer: 1, component: 'ground' },
  { layer: 2, component: 'ground' },
  { layer: 3, component: 'surface' },
] as const

function gearRecipe(direction: 'gearClockwise' | 'gearCounterclockwise'): BoardTileRecipe {
  return {
    slices: [
      { layer: 0, component: 'ground', shadow: true },
      { layer: 1, component: 'gear1' },
      { layer: 2, component: 'gear2' },
      // The mechanism is flush with the surface, below the robots.
      { layer: 3, component: 'gear3' },
      { layer: 3, component: 'gear4' },
      { layer: 3, component: 'gear5' },
      { layer: 3, component: 'gear6' },
      { layer: 3, component: 'gear7' },
      { layer: 3, component: direction },
    ],
  }
}

export const BOARD_RECIPES: Readonly<
  Record<BoardRecipeName, BoardTileRecipe>
> = {
  empty: { slices: EMPTY_SLICES },
  gearClockwise: gearRecipe('gearClockwise'),
  gearCounterclockwise: gearRecipe('gearCounterclockwise'),
  antenna: {
    stackBaseLayer: 3,
    slices: [
      { layer: 0, component: 'ground', shadow: true },
      { layer: 1, component: 'antenna1' },
      { layer: 2, component: 'antenna2' },
      { layer: 3, component: 'antenna3' },
      { layer: 4, component: 'antenna4' },
      { layer: 5, component: 'antenna5' },
      { layer: 6, component: 'antenna6' },
      { layer: 7, component: 'antenna7' },
      { layer: 8, component: 'antenna8' },
      { layer: 9, component: 'antenna9' },
      { layer: 10, component: 'antenna10' },
    ],
  },
  hole: { hole: true, slices: [] },
  reboot: {
    slices: [
      ...EMPTY_SLICES,
      { layer: 3, component: 'reboot1', order: 1 },
      { layer: 3, component: 'reboot2', order: 1 },
      { layer: 3, component: 'reboot3', order: 1 },
      { layer: 3, component: 'reboot4', order: 1 },
      { layer: 3, component: 'rebootClearance', order: 1 },
    ],
  },
  // Built like a gear tile: the tile is flush with the floor and its cube
  // stands on it, below the robots.
  energy: {
    stackBaseLayer: 3,
    slices: [
      { layer: 0, component: 'ground', shadow: true },
      { layer: 1, component: 'energy1' },
      { layer: 2, component: 'energy2' },
      { layer: 3, component: 'energy3' },
      { layer: 3, component: 'energy4' },
      { layer: 3, component: 'energy5' },
      { layer: 3, component: 'energy6' },
      { layer: 3, component: 'energy7' },
      { layer: 4, component: 'energyCube1' },
      { layer: 5, component: 'energyCube2' },
      { layer: 6, component: 'energyCube3' },
      { layer: 6, component: 'energyCube4', order: 1 },
    ],
  },
  pillar: {
    slices: [
      { layer: 0, component: 'wallBlack', shadow: true },
      { layer: 1, component: 'wallBlack' },
      { layer: 2, component: 'wallYellow' },
      { layer: 3, component: 'wallYellow' },
      { layer: 4, component: 'wallBlack' },
      { layer: 5, component: 'wallBlack' },
      { layer: 6, component: 'wallYellow' },
      { layer: 7, component: 'wallYellow' },
      { layer: 8, component: 'wallBlack' },
      { layer: 9, component: 'wallBlack' },
      { layer: 10, component: 'wallYellow' },
      { layer: 11, component: 'wallYellow' },
      { layer: 12, component: 'wallYellow' },
      { layer: 13, component: 'wallYellow' },
    ],
  },
  pushPanel: {
    stackBaseLayer: 3,
    slices: [
      ...EMPTY_SLICES,
      { layer: 3, component: 'pushPanelCap' },
      { layer: 4, component: 'pushPanelShoulder' },
      { layer: 5, component: 'pushPanelCentre' },
      { layer: 6, component: 'pushPanelShoulder' },
      { layer: 7, component: 'pushPanel' },
    ],
  },
  laser: {
    stackBaseLayer: 3,
    slices: [
      ...EMPTY_SLICES,
      { layer: 3, component: 'laser1', order: 1 },
      { layer: 4, component: 'laser1' },
      { layer: 5, component: 'laser1' },
      { layer: 6, component: 'laser3' },
    ],
  },
  conveyor: {
    slices: [
      ...EMPTY_SLICES,
      { layer: 3, component: 'conveyor', order: 1 },
    ],
  },  
}

// Laser beams are drawn in code, in the same coordinate space as the laser
// mount sprite: a `size` unit square facing east, scaled by laser1's width.
export const LASER_BEAM = {
  layer: 5,
  size: 72,
  startX: 10,
  ripple: { fire: 0.1, hit: 0.25 },
  robot: { layer: 9, startX: 71, liftLayer: 3 },
  thickness: 3,
  // One beam per emitter box on the mount; see lasers.hbls
  centres: {
    1: [36.4593],
    2: [26.9593, 45.9593],
    3: [17.4593, 36.4593, 55.4593],
  },
  glowBlur: 5.7,
  glowInset: 5,
} as const

export const BOARD_EDGE_WALL_SLICES = [
  { layer: 0, component: 'wallEdgeBlack', order: 2 },
  { layer: 1, component: 'wallEdgeBlack', order: 2 },
  { layer: 2, component: 'wallEdgeYellow', order: 2 },
  { layer: 3, component: 'wallEdgeYellow', order: 2 },
  { layer: 4, component: 'wallEdgeBlack', order: 2 },
  { layer: 5, component: 'wallEdgeBlack', order: 2 },
  { layer: 6, component: 'wallEdgeYellow', order: 2 },
  { layer: 7, component: 'wallEdgeYellow', order: 2 },
] as const

validateBoardRendering(BOARD_CONFIG, BOARD_COMPONENTS, BOARD_RECIPES)
