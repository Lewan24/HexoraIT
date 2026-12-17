import { useEffect, useState } from 'react'
import { ArrowUpRight, Plus, Unlink } from 'lucide-react'
import type { NavigateWorkspace } from '../App'
import { ApiError } from '../api/http'
import { assetsApi } from '../api/resources'
import type { Asset, AssetRelation, RelationKind } from '../api/types'
import { useApp } from '../context/useApp'
import { tr } from '../i18n'
import AssetPicker from './AssetPicker'

const labels = {
  rackMount: ['Mounted device', 'Mounted in'],
  runsOn: ['Runs on', 'Hosts'],
  dependsOn: ['Depends on', 'Required by'],
  connectsThrough: ['Connects through', 'Provides connectivity for'],
} satisfies Record<RelationKind, [string, string]>
const primary = 'inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-500 px-4 text-sm font-medium text-white hover:bg-blue-400 disabled:opacity-50'
const secondary = 'min-h-11 rounded-lg border border-edge-default px-4 text-sm text-ink-secondary hover:bg-navy-700 disabled:opacity-50'

export default function AssetRelations({ asset, navigate }: { asset: Asset; navigate: NavigateWorkspace }) {
  const { assets, canRead, canWrite, toast } = useApp()
  const [links, setLinks] = useState<AssetRelation[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [editing, setEditing] = useState(false)
  const [kind, setKind] = useState<RelationKind>('dependsOn')
  const [selection, setSelection] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    assetsApi.relations(asset.id).then(result => { if (active) setLinks(result) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [asset.id, attempt])

  if (failed) return <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-amber-400">
    {tr('Failed to load relations.')}
    <button className={secondary} onClick={() => { setFailed(false); setAttempt(n => n + 1) }}>{tr('Retry')}</button>
  </div>
  if (!links) return <p role="status">{tr('Loading…')}</p>

  const devices = new Map(assets.filter(a => a.id !== asset.id && canRead('assets', a.id)).map(a => [a.id, a]))
  const rows = links.flatMap(link => {
    const forward = link.sourceId === asset.id
    const device = devices.get(forward ? link.targetId : link.sourceId)
    return device ? [{ link, device, label: tr(labels[link.kind][forward ? 0 : 1]) }] : []
  }).sort((a, b) => a.label.localeCompare(b.label) || a.device.name.localeCompare(b.device.name))
  const existing = new Set(links.filter(l => l.sourceId === asset.id && l.kind === kind).map(l => l.targetId))
  const options = [...devices.values()].filter(a => !existing.has(a.id))
  const target = options.find(a => a.id === selection[0])
  const writable = canWrite('assets', asset.id)
  const cancel = () => { setEditing(false); setSelection([]) }

  const add = async () => {
    if (!target || busy || !writable) return
    setBusy(true)
    try {
      const created = await assetsApi.addRelation(asset.id, target.id, kind)
      setLinks([...links, created])
      cancel()
    } catch (error) {
      toast(tr(error instanceof ApiError && error.status === 409 ? 'This relation already exists.' : 'Failed to save relation.'), 'error')
    } finally { setBusy(false) }
  }
  const remove = async (link: AssetRelation) => {
    if (busy || !canWrite('assets', link.sourceId) || !window.confirm(tr('Remove this relation? Both devices will remain in the inventory.'))) return
    setBusy(true)
    try {
      await assetsApi.removeRelation(link.sourceId, link.id)
      setLinks(links.filter(l => l.id !== link.id))
    } catch { toast(tr('Failed to remove relation.'), 'error') }
    finally { setBusy(false) }
  }

  return <section className="space-y-4" aria-label={tr('Dependencies')}>
    {writable && (editing ? <div className="space-y-4 rounded-xl border border-edge-default bg-navy-800 p-4">
      <label className="block space-y-2 text-sm text-ink-secondary">
        <span>{tr('Relation type')}</span>
        <select className="block min-h-11 w-full rounded-lg border border-edge-default bg-navy-700 px-3 text-ink-primary"
          value={kind} disabled={busy} onChange={event => { setKind(event.target.value as RelationKind); setSelection([]) }}>
          {Object.entries(labels).filter(([key]) => key !== 'rackMount').map(([key, pair]) => <option key={key} value={key}>{tr(pair[0])}</option>)}
        </select>
      </label>
      {options.length ? <AssetPicker single options={options} assetIds={selection} setAssetIds={setSelection} busy={busy} />
        : <p role="status" className="text-sm text-ink-muted">{tr('No other devices available for this relation.')}</p>}
      {target && <p className="wrap-anywhere text-sm text-ink-secondary">{asset.name} → {tr(labels[kind][0])} → {target.name}</p>}
      <div className="flex flex-wrap gap-2">
        <button className={primary} onClick={add} disabled={busy || !target}>{tr('Add relation')}</button>
        <button className={secondary} onClick={cancel} disabled={busy}>{tr('Cancel')}</button>
      </div>
    </div> : <button className={primary} disabled={busy} onClick={() => setEditing(true)}><Plus size={16} />{tr('Add relation')}</button>)}
    {!rows.length && !editing && <p role="status" className="text-sm text-ink-secondary">{tr('No linked devices.')}</p>}
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(({ link, device, label }) => <li key={link.id} className="flex min-w-0 items-center rounded-xl border border-edge-default bg-navy-800 hover:border-blue-500/60">
        <button className="min-w-0 flex-1 space-y-1 rounded-xl p-4 text-left wrap-anywhere" onClick={() => navigate('asset-detail', device.id, { section: 'relations' })}>
          <span className="flex items-center justify-between gap-2 text-xs text-ink-secondary">{label}<ArrowUpRight size={16} className="shrink-0 text-ink-link" /></span>
          <span className="block text-sm font-medium text-ink-primary">{device.name}</span>
          <span className="block text-xs text-ink-muted">{[device.ip, device.location].filter(Boolean).join(' · ')}</span>
        </button>
        {link.kind !== 'rackMount' && canWrite('assets', link.sourceId) && <button className="mr-1 rounded-lg p-3 text-ink-muted hover:text-red-400" disabled={busy}
          aria-label={tr('Remove link to {{name}}', { name: device.name })} title={tr('Remove link')} onClick={() => remove(link)}><Unlink size={16} /></button>}
      </li>)}
    </ul>
  </section>
}
