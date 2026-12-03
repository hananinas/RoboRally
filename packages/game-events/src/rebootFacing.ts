import { z } from 'zod'

export const submitRebootFacingSchema = z.strictObject({
  choiceId: z.uuid(),
  orientation: z.enum(['NORTH', 'EAST', 'SOUTH', 'WEST']),
}).readonly()

export type SubmitRebootFacing = z.infer<typeof submitRebootFacingSchema>

export const rebootChoiceReadySchema = z.strictObject({ choiceId: z.uuid() }).readonly()
export type RebootChoiceReady = z.infer<typeof rebootChoiceReadySchema>
