import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import RobotPreview from '../../../../../src/ui/shared/robots/RobotPreview.tsx'
import { parseRobotSheet, type RobotPreviewDefinition } from '../../../../../src/ui/shared/robots/robotPreviews.ts'

const SHEET = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">
  <symbol id="demo1" viewBox="0 0 57 87"><rect x="1" y="1" width="2" height="2" /></symbol>
  <symbol id="demo2" viewBox="0 0 57 87"><rect x="3" y="3" width="4" height="4" /></symbol>
</svg>`

describe('RobotPreview', () => {
  it.each([2, 8])('renders a supplied %i-layer sprite without a model-specific branch', (count) => {
    const sprite: RobotPreviewDefinition = {
      viewBox: '0 0 120 80',
      previewSize: 160,
      layers: Array.from({ length: count }, (_, index) => `<circle cx="${index + 1}" cy="20" r="10" />`),
    }
    const markup = renderToStaticMarkup(<RobotPreview sprite={sprite} />)

    expect(markup.match(/<svg /g)).toHaveLength(count)
    expect(markup.match(/viewBox="0 0 120 80"/g)).toHaveLength(count)
    expect(markup).toContain(`--layer:${count - 1}`)
    expect(markup).toContain(`<circle cx="${count}"`)
    expect(markup).toContain('--robot-preview-size:160px')
  })

  it('takes one layer per symbol in a sheet, and its viewBox', () => {
    const sheet = parseRobotSheet(SHEET)

    expect(sheet?.layers).toHaveLength((SHEET.match(/<symbol\b/g) ?? []).length)
    expect(sheet?.viewBox).toBe('0 0 57 87')
  })

  it('has nothing to show for a sheet without symbols', () => {
    expect(parseRobotSheet('<svg xmlns="http://www.w3.org/2000/svg"></svg>')).toBeUndefined()
  })

  it('renders only symbol contents, so repeated previews cannot collide on an id', () => {
    const sprite = { ...parseRobotSheet(SHEET)!, previewSize: 112 }
    const markup = renderToStaticMarkup(<><RobotPreview sprite={sprite} /><RobotPreview sprite={sprite} /></>)

    expect(markup).not.toContain('<symbol')
    expect(markup).not.toContain('id="demo')
    expect(markup).not.toContain('<use')
    expect(markup).toContain('<rect')
  })
})
