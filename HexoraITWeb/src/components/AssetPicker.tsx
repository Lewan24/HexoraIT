import type { Asset } from '../api/types'
import { useState, type Dispatch, type SetStateAction } from 'react'
import { useApp } from '../context/useApp'
import { tr } from '../i18n'

interface Props {
  options?: Asset[]
  single?: boolean
  assetIds: string[]
  setAssetIds: Dispatch<SetStateAction<string[]>>
  busy: boolean
}

export default function AssetPicker({ assetIds, setAssetIds, busy, options, single }: Props) {
  const { assets, canRead } = useApp()
  const [assetSearch, setAssetSearch] = useState('')
  const available = (options ?? assets).filter(a => canRead('assets', a.id))
  const matches = available.filter(a => [a.name, a.ip, a.location].some(value =>
    value?.toLowerCase().includes(assetSearch.trim().toLowerCase())))
  if (!available.length) return null

  return (
    <fieldset disabled={busy} className="min-w-0 space-y-2">
      <legend className="text-xs font-medium text-ink-secondary">{tr('Linked Assets')}</legend>
      <input type="search" className="w-full rounded-lg border border-edge-default bg-navy-700 px-3 py-2 text-xs text-ink-primary focus:border-blue-500" aria-label={tr('Search linked resources')}
        placeholder={tr('Search linked resources')} value={assetSearch} onChange={event => setAssetSearch(event.target.value)} />
      <div className="grid max-h-36 grid-cols-1 gap-2 overflow-auto sm:grid-cols-2">
        {matches.length === 0 && <p className="text-xs text-ink-muted">{tr('No records found.')}</p>}
        {matches.map(asset => (
          <label key={asset.id} className="flex min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-edge-default bg-navy-700 p-2 text-xs hover:border-blue-400 has-checked:border-blue-500 has-checked:bg-blue-500/10">
            <input type={single ? 'radio' : 'checkbox'} name={single ? 'targetAsset' : undefined} checked={assetIds.includes(asset.id)} onChange={event => {
              if (single) { setAssetIds([asset.id]); return }
              const checked = event.target.checked
              setAssetIds(previous => checked ? [...previous, asset.id] : previous.filter(id => id !== asset.id))
            }} />
            <span className="min-w-0 wrap-anywhere text-ink-primary">{asset.name}
              <span className="block text-ink-secondary">{asset.ip || asset.location}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
