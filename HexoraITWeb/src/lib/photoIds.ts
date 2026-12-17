import type { PhotoChange } from '../api/types'

export function photoIds(ids: string[] = [], changes: PhotoChange[]) {
  return [...ids.filter(id => !changes.some(c => c.id === id)), ...changes.filter(c => c.content).map(c => c.id)]
}
