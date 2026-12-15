import { ExternalLink } from 'lucide-react'
import type { Asset } from '../api/types'
import { useApp } from '../context/useApp'
import { tr } from '../i18n'

export default function LinkedAsset({ asset, newTab = true }: { asset: Pick<Asset, 'id' | 'name'>; newTab?: boolean }) {
  const { currentOrg, canRead } = useApp()
  if (!currentOrg || !canRead('assets', asset.id)) return null

  const params = new URLSearchParams({ view: 'asset-detail', item: asset.id, org: currentOrg.id })
  return (
    <a href={`${import.meta.env.BASE_URL}?${params}`} target={newTab ? '_blank' : undefined} rel={newTab ? 'noopener noreferrer' : undefined}
      className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-lg border border-edge-default bg-navy-700 px-3 py-1.5 text-xs font-medium text-ink-link hover:border-blue-500/60 focus-visible:outline-blue-400">
      <span className="wrap-anywhere">{asset.name}</span>
      {newTab && <>
        <ExternalLink size={14} className="shrink-0" />
        <span className="sr-only">{tr('Open asset in a new tab')}</span>
      </>}
    </a>
  )
}
