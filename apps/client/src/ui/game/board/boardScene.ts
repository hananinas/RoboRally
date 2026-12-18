/*
 * Authors:
 * Nathan Dane - s244832
 * Charlie Goddard - s245415
 * Abid - s252729
 * Bence Gattyan - s204773
 */

import { holeProfile, tileCentre, type TileCentre } from './boardMath.ts'
import { BOARD_EDGE_WALL_SLICES } from './boardConfig.ts'
import type {
  BoardCell,
  BoardComponentName,
  BoardRecipeName,
  BoardRenderConfig,
  BoardRenderModel,
  BoardSlice,
  BoardTileRecipe,
  BoardVisualComponent,
} from '../../../domain/game/board/boardModel.ts'
import { BOARD_WALL_SIDES, hasAllWalls } from '../../../domain/game/board/boardModel.ts'
import { laserAngle } from './laserBeam.ts'

export type BoardScenePiece = Readonly<{
  cell: BoardCell
  component: BoardVisualComponent
  componentName: BoardComponentName
  height: number
  angle?: number
  key: string
  liftHeight: number
  slice: BoardSlice
  tileCentre: TileCentre
}>

export type BoardSceneHole = Readonly<{
  cell: BoardCell
  depths: ReturnType<typeof holeProfile>
  key: string
  tileCentre: TileCentre
}>

export type BoardSceneTile = Readonly<{
  cell: BoardCell
  hole: boolean
  tileCentre: TileCentre
}>

export type BoardScene = Readonly<{
  holes: readonly BoardSceneHole[]
  planes: readonly (readonly BoardScenePiece[])[]
  tiles: readonly BoardSceneTile[]
}>

export function createBoardScene(
  board: BoardRenderModel,
  config: BoardRenderConfig,
  components: Readonly<Record<BoardComponentName, BoardVisualComponent>>,
  recipes: Readonly<Record<BoardRecipeName, BoardTileRecipe>>,
): BoardScene {
  // Pieces stay grouped by global plane to preserve cross-tile paint order
  const planes: BoardScenePiece[][] = Array.from(
    { length: config.aboveGroundLayers + 1 },
    () => [],
  )
  const holes: BoardSceneHole[] = []
  const tiles: BoardSceneTile[] = []

  for (const cell of board.cells) {
    const pillar = hasAllWalls(cell.walls)
    const antenna = board.antenna?.x === cell.x && board.antenna.y === cell.y
      ? board.antenna : undefined
    const recipe = recipes[antenna ? 'antenna' : pillar ? 'pillar' : cell.reboot ? 'reboot'
      : cell.energyTile ? 'energy' : cell.tile]
    const centre = tileCentre(cell, board, config)
    tiles.push({ cell, hole: recipe.hole ?? false, tileCentre: centre })

    if (recipe.hole) {
      holes.push({
        cell,
        depths: holeProfile(config.hole),
        key: `${cell.x},${cell.y},hole`,
        tileCentre: centre,
      })
    } else {
      recipe.slices.forEach((slice, sliceIndex) => {
        addSlice(slice, sliceIndex, recipe.stackBaseLayer)
      })
    }

    if (!pillar) {
      for (const side of BOARD_WALL_SIDES) {
        if (!cell.walls[side]) continue
        BOARD_EDGE_WALL_SLICES.forEach((slice, sliceIndex) => {
          addSlice({ ...slice, wall: side }, sliceIndex)
        })
      }
    }

    function addSlice(
      slice: BoardSlice,
      sliceIndex: number,
      stackBaseLayer?: number,
    ) {
      if (slice.component === 'rebootClearance' && cell.clearanceDirection === undefined) return
      if (slice.component.startsWith('energyCube') && !cell.energyCube) return
      const height = slice.layer / config.parallaxReferenceLayer
      const liftHeight =
        stackBaseLayer === undefined
          ? height
          : Math.min(
              height,
              stackBaseLayer / config.parallaxReferenceLayer,
            )
      const baseComponent = components[slice.component]
      // Conveyors and lasers pick their artwork from the tile they sit on.
      const symbol = slice.component === 'conveyor' && cell.tile === 'conveyor'
        ? cell.sprite
        : cell.tile === 'laser' ? `${baseComponent.asset?.symbol}-s${cell.laserStrength}` : undefined

      const component: BoardVisualComponent =
        symbol !== undefined && baseComponent.asset
          ? { ...baseComponent, asset: { ...baseComponent.asset, symbol } }
          : baseComponent

      const angle = antenna && !slice.wall
        ? antenna.angle * 180 / Math.PI - 90
        : cell.tile === 'pushPanel' && component.asset ? laserAngle(cell.direction)
        : cell.tile === 'laser' && component.asset ? laserAngle(cell.laserOrientation)
        : undefined
      planes[slice.layer].push({
        cell,
        component,
        componentName: slice.component,
        height,
        angle,
        key: `${cell.x},${cell.y},${slice.layer},${slice.component},${slice.wall ?? 'tile'},${sliceIndex}`,
        liftHeight,
        slice,
        tileCentre: centre,
      })
    }
  }

  return { holes, planes, tiles }
}
