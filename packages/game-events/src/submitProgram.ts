/*
 * Authors:
 * Bence Gattyan - s204773
 * Abid - s252729
 * Nathan Dane - s244832
 * Malte Janssen - s254294
 * Pratha - s261483
 * Hanan Choudhary Hadayat- s253866
 * Eirik Sigurstein - s242338
 * Charlie Goddard - s245415
 */

import { z } from 'zod'

const cardIdSchema = z.uuid()

const programCardIdsSchema = z
  .tuple([
    cardIdSchema,
    cardIdSchema,
    cardIdSchema,
    cardIdSchema,
    cardIdSchema,
  ])
  .refine((cardIds) => new Set(cardIds).size === cardIds.length, {
    message: 'Card IDs must be unique',
  })
  .readonly()

export const submitProgramSchema = z
  .strictObject({
    cardIds: programCardIdsSchema,
  })
  .readonly()

export type ProgramCardIds = z.infer<typeof programCardIdsSchema>
export type SubmitProgram = z.infer<typeof submitProgramSchema>
