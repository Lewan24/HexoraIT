import type { PasswordFolder } from '../api/types'

export function folderTrail(folders: ReadonlyMap<string, PasswordFolder>, id: string | null | undefined) {
  const trail: PasswordFolder[] = []
  const visited = new Set<string>()
  for (let cursor = id; cursor && !visited.has(cursor); ) {
    const folder = folders.get(cursor)
    if (!folder) break
    visited.add(cursor)
    trail.push(folder)
    cursor = folder.parentId
  }
  return trail.reverse()
}

export function folderOptions(folders: PasswordFolder[], excludeId?: string) {
  const byId = new Map(folders.map(folder => [folder.id, folder]))
  return folders.flatMap(folder => {
    const trail = folderTrail(byId, folder.id)
    return trail.some(part => part.id === excludeId)
      ? []
      : [{ id: folder.id, label: trail.map(part => part.name).join(' / ') }]
  }).sort((a, b) => a.label.localeCompare(b.label))
}
