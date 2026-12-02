import { createBoardRenderModel, type BoardAssignments, type BoardPoint, type BoardRenderModel } from './boardModel.ts'

export function wholeGrid(columns: number, rows: number): readonly BoardPoint[] {
  return Array.from({ length: rows }, (_, y) =>
    Array.from({ length: columns }, (_, x) => ({ x, y })),
  ).flat()
}

// Most boards are a plain rectangle; only a course assembled from several
// gameboards leaves part of its bounding box off the board.
export function rectangularBoard(
  columns: number,
  rows: number,
  assignments: Omit<BoardAssignments, 'area'> = {},
): BoardRenderModel {
  return createBoardRenderModel(columns, rows, { ...assignments, area: wholeGrid(columns, rows) })
}
