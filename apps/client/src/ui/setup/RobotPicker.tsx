/*
 * Authors:
 * Nathan Dane - s244832
 * Pratha - s261483
 */

import type { ColorOption, RobotDesign } from '@robo-rally/game-events'
import RobotPreview from '../shared/robots/RobotPreview.tsx'
import { useRobotSprites } from '../shared/robots/robotSprites.tsx'
import { placeholderPreview } from '../shared/robots/robotPreviews.ts'
import './RobotPicker.css'

type Props = {
  robots: readonly RobotDesign[]
  selectedRobotId: string
  selectedColorHex?: string
  takenColorHexes: Set<string>
  colors: readonly ColorOption[]
  disabled: boolean
  onSelect: (robotDesignId: string, colorHex?: string) => Promise<boolean>
}

export default function RobotPicker({ robots, selectedRobotId, selectedColorHex, takenColorHexes, colors, disabled, onSelect }: Props) {
  const selectedRobot = robots.find((option) => option.id === selectedRobotId)
  const choices = robots
  const robot = selectedRobot && choices.some((option) => option.id === selectedRobot.id)
    ? selectedRobot
    : choices[0]
  const sprites = useRobotSprites()
  const preview = robot ? sprites.get(robot.id) ?? placeholderPreview : undefined
  
  const displayColor = selectedColorHex ?? colors[0]?.hex

  function chooseRobot(robotDesignId: string) {
    if (!disabled && robotDesignId !== robot?.id) void onSelect(robotDesignId, displayColor)
  }

  function chooseColor(colorHex: string) {
    if (!disabled && !takenColorHexes.has(colorHex)) {
      if (robot) void onSelect(robot.id, colorHex)
    }
  }

  const isColorTaken = (colorHex: string) => takenColorHexes.has(colorHex)

  return (
    <div className="robot-picker">
      <header className="robot-picker__heading">
        <h2 className="entry-panel__eyebrow">Your robot</h2>
        <span className="robot-picker__tag">Preview</span>
      </header>
      <div className="robot-picker__stage" aria-hidden="true">
        <div className="robot-picker__platform">
          <span className="robot-picker__base" />
          <span className="robot-picker__top">
            <svg className="robot-picker__surface" viewBox="-94 -94 188 188" preserveAspectRatio="none">
              <g className="robot-picker__markings">
                <path d="M-23 -68 A72 72 0 0 1 23 -68 M68 -23 A72 72 0 0 1 68 23 M23 68 A72 72 0 0 1 -23 68 M-68 23 A72 72 0 0 1 -68 -23" />
              </g>
            </svg>
          </span>
        </div>
        {robot && preview && <RobotPreview sprite={preview} color={displayColor} />}
      </div>
      <div aria-live="polite">
        <div className="robot-picker__selected">
          <h3>{robot?.name ?? 'No robot selected'}</h3>
          <p>Choose your robot</p>
        </div>
      </div>
      <div className="robot-picker__choices" role="group" aria-label="Choose a robot">
        {choices.map((option, choiceIndex) => {
          const selected = option.id === robot?.id
          return (
            <button
              className="robot-picker__choice"
              type="button"
              key={option.id}
              aria-label={`Robot option ${choiceIndex + 1}`}
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => chooseRobot(option.id)}
            >
              <RobotPreview sprite={sprites.get(option.id) ?? placeholderPreview} />
            </button>
          )
        })}
      </div>
      {robots.length === 0 && <p className="robot-picker__help">No robots are currently available.</p>}
      <fieldset className="robot-picker__colours" disabled={disabled}>
        <legend>Player colour</legend>
        <div className="robot-picker__swatches">
          {colors.map(({ hex, name: colorName }) => {
            const taken = isColorTaken(hex)
            return (
              <button
                className="robot-picker__swatch"
                type="button"
                key={hex}
                aria-label={colorName}
                aria-pressed={displayColor === hex}
                disabled={disabled || taken}
                onClick={() => chooseColor(hex)}
                title={taken ? 'This color is already taken by another player' : ''}
                style={{ backgroundColor: hex }}
              >
                {displayColor === hex && <span aria-hidden="true">✓</span>}
                {taken && <span className="robot-picker__swatch-unavailable" aria-hidden="true">✕</span>}
              </button>
            )
          })}
        </div>
      </fieldset>
    </div>
  )
}
