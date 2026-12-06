import { expectTypeOf, test } from 'vitest'
import type {
  EnvironmentStepResolved,
  RobotActionResolved,
  ServerToClientEvents,
} from '../src/index.js'

test('environment results do not require or reveal a programming card', () => {
  const result = {
    gameId: 'game',
    kind: 'CHECKPOINTS',
    checkpointProgress: [{ playerId: 'player', lastCheckpoint: 1 }],
  } satisfies EnvironmentStepResolved

  expectTypeOf<ServerToClientEvents['environment.stepResolved']>()
    .toBeCallableWith(result)
  expectTypeOf<EnvironmentStepResolved>().not.toMatchTypeOf<RobotActionResolved>()
  expectTypeOf<EnvironmentStepResolved>().not.toHaveProperty('instruction')
})

test('gear results require complete robot positions', () => {
  expectTypeOf<{ robotId: string; position: { x: number; y: number } }>()
    .not.toMatchTypeOf<Extract<EnvironmentStepResolved, { kind: 'GEARS' }>['robots'][number]>()
})

test('each step carries only its own changes', () => {
  expectTypeOf<{ gameId: string; kind: 'GEARS'; robots: []; checkpointProgress: [] }>()
    .not.toMatchTypeOf<EnvironmentStepResolved>()
  expectTypeOf<{ gameId: string; kind: 'CHECKPOINTS'; checkpointProgress: []; robots: [] }>()
    .not.toMatchTypeOf<EnvironmentStepResolved>()
})

test('energy results name the space, the source and the new total', () => {
  const result = {
    gameId: 'game',
    kind: 'ENERGY',
    energyCollected: [{ playerId: 'player', position: { x: 1, y: 2 }, source: 'SPACE', energy: 1 }],
  } satisfies EnvironmentStepResolved

  expectTypeOf<ServerToClientEvents['environment.stepResolved']>()
    .toBeCallableWith(result)
  expectTypeOf<{ gameId: string; kind: 'ENERGY'; energyCollected: []; robots: [] }>()
    .not.toMatchTypeOf<EnvironmentStepResolved>()
  expectTypeOf<{ gameId: string; kind: 'GEARS'; robots: []; energyCollected: [] }>()
    .not.toMatchTypeOf<EnvironmentStepResolved>()
  expectTypeOf<Extract<EnvironmentStepResolved, { kind: 'ENERGY' }>['energyCollected'][number]['source']>()
    .toEqualTypeOf<'SPACE' | 'BANK'>()
})
