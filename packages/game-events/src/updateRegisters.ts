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

const registerCardIdSchema = z.uuid().nullable()

const registerCardIdsSchema = z
  .tuple([
    registerCardIdSchema,
    registerCardIdSchema,
    registerCardIdSchema,
    registerCardIdSchema,
    registerCardIdSchema,
  ])
  .readonly()

export const updateRegistersSchema = z
  .strictObject({
    cardIds: registerCardIdsSchema,
  })
  .readonly()

export type RegisterCardIds = z.infer<typeof registerCardIdsSchema>
export type UpdateRegisters = z.infer<typeof updateRegistersSchema>
