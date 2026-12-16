export function fitsRackPosition(items: { id: string; first: number; height: number }[], id: string,
  first: number, height: number, capacity: number): boolean {
  return Number.isInteger(first) && Number.isInteger(height) && first >= 1 && height >= 1 &&
    first + height - 1 <= capacity && !items.some(i => i.id !== id && first < i.first + i.height && i.first < first + height)
}
