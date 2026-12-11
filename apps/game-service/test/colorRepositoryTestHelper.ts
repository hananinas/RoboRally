import type { ColorOption } from '@robo-rally/game-events'
import type { ColorRepository } from '@/infra/ColorRepository'

export const FAKE_COLORS: readonly ColorOption[] = [
  { hex: '#4d8deb', name: 'Blue' },
  { hex: '#4caf70', name: 'Green' },
  { hex: '#db79a8', name: 'Pink' },
  { hex: '#a67de0', name: 'Purple' },
  { hex: '#e55f5f', name: 'Red' },
  { hex: '#ffc107', name: 'Yellow' },
]

export function fakeColorRepository(offered: readonly ColorOption[] = FAKE_COLORS): ColorRepository {
  return { loadOffered: () => offered }
}
