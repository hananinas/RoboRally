/*
 * Authors:
 * Nathan Dane - s244832
 * Pratha - s261483
 */

export type RobotPreviewDefinition = Readonly<{
  viewBox: string
  /** Trusted, local SVG shapes in bottom-to-top order. */
  layers: readonly string[]
  /** Display size in the large picker; compact previews use their own size. */
  previewSize: number
}>

export const placeholderPreview: RobotPreviewDefinition = {
  viewBox: '0 0 100 100',
  previewSize: 112,
  layers: ['<path d="M50 4 91 28v44L50 96 9 72V28z" fill="var(--robot-colour)"/><path d="m50 17 28 16v34L50 83 22 67V33z" fill="var(--entry-side)"/><circle cx="50" cy="50" r="13" fill="var(--robot-colour)"/>'],
}

export function parseRobotSheet(source: string): Omit<RobotPreviewDefinition, 'previewSize'> | undefined {
  const symbols = Array.from(
    source.matchAll(/<symbol\b[^>]*\bid=["']([^"']+)["'][^>]*viewBox=["']([^"']+)["'][^>]*>([\s\S]*?)<\/symbol>/g),
  )
  const first = symbols[0]
  if (!first) return undefined

  return {
    viewBox: first[2]!,
    layers: symbols.map((symbol) => symbol[3]!),
  }
}
