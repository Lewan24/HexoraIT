import type { Asset, AssetHierarchyLink } from '../api/types'

export type AssetRow = { asset: Asset; depth: number; parent?: Asset; mounted?: boolean }

// Input is already filtered and sorted. Stable grouping preserves the chosen order among peers.
export function assetHierarchy(assets: Asset[], links: AssetHierarchyLink[]): AssetRow[] {
  const rank = new Map(assets.map((a, i) => [a.id, i]))
  const parents = new Map<string, { id: string; mounted: boolean }>()
  for (const { sourceId, targetId, kind } of links) {
    if (kind !== 'rackMount' && kind !== 'runsOn') continue
    if (!rank.has(sourceId) || !rank.has(targetId) || sourceId === targetId) continue
    const mounted = kind === 'rackMount'
    const [child, id] = mounted ? [targetId, sourceId] : [sourceId, targetId]
    const current = parents.get(child)
    if (!current || mounted || (!current.mounted && rank.get(id)! < rank.get(current.id)!))
      parents.set(child, { id, mounted })
  }

  const children = new Map<string, Asset[]>()
  const roots: Asset[] = []
  for (const asset of assets) {
    const parent = parents.get(asset.id)
    if (!parent) roots.push(asset)
    else {
      const group = children.get(parent.id) ?? []
      group.push(asset)
      children.set(parent.id, group)
    }
  }
  const byType = (a: Asset, b: Asset) => Number(b.type === 'Rack') - Number(a.type === 'Rack') || a.type.localeCompare(b.type)
  roots.sort((a, b) => a.location.localeCompare(b.location) || byType(a, b))
  const rows: AssetRow[] = []
  const seen = new Set<string>()
  function append(root: Asset) {
    const stack: AssetRow[] = [{ asset: root, depth: 0 }]
    while (stack.length) {
      const row = stack.pop()!
      if (seen.has(row.asset.id)) continue
      seen.add(row.asset.id)
      rows.push(row)
      const group = children.get(row.asset.id)
      if (group) for (const asset of group.sort(byType).reverse())
        stack.push({ asset, depth: row.depth + 1, parent: row.asset, mounted: parents.get(asset.id)?.mounted })
    }
  }
  roots.forEach(append)
  // Cyclic hosting relations have no root. Keep every matching device accessible once.
  for (const asset of assets) if (!seen.has(asset.id)) append(asset)
  return rows
}
