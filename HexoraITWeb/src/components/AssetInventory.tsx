import { useAuth } from '../context/useAuth'
import { CommentCount } from './Discussion'
import { LayoutGrid, List, ClipboardCheck, ListTree, CornerDownRight } from 'lucide-react'
import LabelButton from './LabelButton'
import AssetStatusBadge from './AssetStatusBadge'
import AssetIcon from './AssetIcon'
import { contextItem } from './ui/contextItems'
import RecordIndex from './RecordIndex'
import AssetLocations from './AssetLocations'
import AssetForm from './AssetForm'
import { ASSET_TYPES, ASSET_STATUSES, CRITICALITIES } from '../lib/assetOptions'
import { tr, useLocale } from '../i18n'
import { useState, useEffect } from 'react'
import {
  Plus, Search, Filter, ChevronUp, ChevronDown, ChevronsUpDown,
  Edit2, Trash2, Eye, Server,
  ChevronLeft, ChevronRight, Star, X, Loader2,
} from 'lucide-react'
import { compareRecordOrder } from '../lib/recordOrder'
import { useWorkspaceCreate } from '../lib/workspaceHistory'
import { useApp } from '../context/useApp'
import { assetsApi } from '../api/resources'
import { assetHierarchy, type AssetRow } from '../lib/assetHierarchy'
import type { Asset, AssetHierarchyLink } from '../api/types'
import type { View } from '../App'

function Criticality({ asset }: { asset: Asset }) {
  if (!asset.criticality || asset.criticality === 'Unspecified') return null
  return <p className={`mt-1 text-[11px] ${asset.criticality === 'Critical' ? 'text-red-400' : 'text-ink-muted'}`}>
    {tr('Criticality')} · {tr('criticality-' + asset.criticality)}
  </p>
}


// ─── Asset Form Modal ─────────────────────────────────────────────────────────

// ─── Delete confirm dialog ─────────────────────────────────────────────────────

function DeleteConfirm({ name, portData, onConfirm, onCancel }: { name: string; portData: boolean; onConfirm: () => Promise<void>; onCancel: () => void }) {
  useLocale()
  const [deleting, setDeleting] = useState(false)

  const handleConfirm = async () => {
    if (deleting) return
    setDeleting(true)
    try {
      await onConfirm()
    } catch {
      setDeleting(false) // stay open so the user can retry or cancel
    }
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (deleting) return; if (e.key === 'Escape') onCancel(); if (e.key === 'Enter') handleConfirm() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onConfirm, onCancel, deleting])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !deleting && onCancel()}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative bg-navy-800 border border-red-500/30 rounded-2xl shadow-2xl w-full max-w-sm p-6" style={{ animation: 'modalIn 0.15s ease-out' }} onClick={e => e.stopPropagation()}>
        <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto mb-4">
          <Trash2 size={18} className="text-red-400" />
        </div>
        <h3 className="text-sm font-semibold text-ink-primary text-center mb-1">{tr("Delete Asset")}</h3>
        <p className="text-xs text-ink-muted text-center mb-5">{tr("Are you sure you want to delete")} <span className="text-ink-primary font-mono">{name}</span>{tr("? This cannot be undone.")}</p>
        {portData && <p className="mb-3 text-sm text-amber-400">{tr('Port deletion warning')}</p>}
        <div className="flex gap-2">
          <button onClick={onCancel} disabled={deleting} className="flex-1 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs transition-colors border border-edge-default disabled:opacity-40">{tr("Cancel")}</button>
          <button onClick={handleConfirm} disabled={deleting} className="flex-1 py-2 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-medium transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5">
            {deleting && <Loader2 size={12} className="animate-spin" />}
            {deleting ? tr("Deleting…") : tr("Delete")}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

type SortKey = keyof Asset
type SortDir = 'asc' | 'desc'

interface Props { navigate: (v: View, id?: string) => void }

// ─── Main ─────────────────────────────────────────────────────────────────────

const views = [['Organized', ListTree], ['Cards', LayoutGrid], ['Table', List]] as const
const pageSizes = [8, 16, 24, 48, 96]

export default function AssetInventory(props: Props) {
  const { currentOrg } = useApp()
  const { user } = useAuth()
  const storageKey = 'hexorait:assets:' + user?.id + ':' + currentOrg?.id
  return <AssetList key={storageKey} storageKey={storageKey} {...props} />
}

function AssetList({ navigate, storageKey }: Props & { storageKey: string }) {
  useLocale()
  const { currentOrg, assets, inventory = [], isLoading, addAsset, updateAsset, deleteAsset, toggleStarAsset, canWrite } = useApp()

  const [query, setQuery] = useState('')
  const [view, setView] = useState<typeof views[number][0]>('Organized')
  const organized = view === 'Organized'
  const [links, setLinks] = useState<AssetHierarchyLink[] | null>()
  const [attempt, setAttempt] = useState(0)
  const orgId = currentOrg?.id
  useEffect(() => {
    if (!organized || !orgId) return
    let active = true
    assetsApi.hierarchy(orgId).then(result => { if (active) setLinks(result) })
      .catch(() => { if (active) setLinks(null) })
    return () => { active = false }
  }, [organized, orgId, attempt])
  const [locationId, setLocationId] = useState('')
  const [place, setPlace] = useState('')
  const [typeFilter, setTypeFilter] = useState('All')
  const [criticality, setCriticality] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [sortKey, setSortKey] = useState<SortKey | 'manual'>('manual')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [[page, pageSize], paginate] = useState<[number, number]>(() => {
    try {
      const [savedPage, size] = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
      if (Number.isSafeInteger(savedPage) && savedPage > 0 && pageSizes.includes(size)) return [savedPage, size]
    } catch { /* Storage may be disabled or invalid. */ }
    return [1, 24]
  })
  const setPage = (next: number) => paginate([next, pageSize])
  const { createOpen, openCreate, closeCreate } = useWorkspaceCreate()
  const [editAsset, setEditAsset] = useState<Asset | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Asset | null>(null)
  const [bulkDeleting, setBulkDeleting] = useState(false)


  const numbers = new Map(inventory.flatMap(e => e.assetIds.map(id => [id, e.number] as const)))
  const filtered = assets
    .filter(a =>
      (!place || (place === '-' ? !a.locationId : place.startsWith(':') ? !a.locationId && a.location === place.slice(1) :
        !!a.locationId && (a.location === place.slice(1) || a.location.startsWith(place.slice(1) + ' › ')))) &&
      (typeFilter === 'All' || a.type === typeFilter) &&
      (criticality === 'All' || (a.criticality ?? 'Unspecified') === criticality) &&
      (statusFilter === 'All' || a.status === statusFilter) &&
      (numbers.get(a.id)?.toLowerCase().includes(query.toLowerCase()) || a.name.toLowerCase().includes(query.toLowerCase()) || a.ip.includes(query) || a.location.toLowerCase().includes(query.toLowerCase()) || a.owner.toLowerCase().includes(query.toLowerCase()) || a.technicalOwner?.toLowerCase().includes(query.toLowerCase()))
    )
    .sort((a, b) => {
      if (sortKey === 'manual') return compareRecordOrder(a, b)
      const av = String(a[sortKey]); const bv = String(b[sortKey])
      return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av)
    })

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, pages)
  useEffect(() => {
    if (isLoading || !assets.length) return
    try { localStorage.setItem(storageKey, JSON.stringify([safePage, pageSize])) }
    catch { /* Keep pagination available without storage. */ }
  }, [storageKey, safePage, pageSize, isLoading, assets.length])
  const offset = (safePage - 1) * pageSize
  const rows: AssetRow[] = organized && links
    ? assetHierarchy(filtered, links).slice(offset, offset + pageSize)
    : filtered.slice(offset, offset + pageSize).map(asset => ({ asset, depth: 0 }))
  const paged = rows.map(row => row.asset)

  const sort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc')
      return
    }

    setSortKey(key)
    setSortDir('asc')
  }
  const SortIcon = ({ k }: { k: SortKey }) => sortKey === k ? (sortDir === 'asc' ? <ChevronUp size={11} /> : <ChevronDown size={11} />) : <ChevronsUpDown size={11} className="opacity-30" />
  const toggleSelect = (id: string) => {
    if (!canWrite('assets', id)) return
    setSelected(prev => {
      const next = new Set(prev)

      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }

      return next
    })
  }
  const selectable = paged.filter(a => canWrite('assets', a.id))
  const allSelected = selectable.length > 0 && selectable.every(a => selected.has(a.id))

  const onlineCount = assets.filter(a => a.status === 'online').length

  const handleBulkDelete = async () => {
    if (!window.confirm(tr("Delete {{count}} selected items?", { count: selected.size }))) return
    setBulkDeleting(true)
    // Settle all deletes even if some fail — a failed one keeps its row,
    // rather than one rejection aborting the whole batch silently.
    await Promise.allSettled(Array.from(selected).filter(id => canWrite('assets', id)).map(id => deleteAsset(id)))
    setSelected(new Set())
    setBulkDeleting(false)
  }

  if (isLoading) {
    return (
      <div className="p-6 flex items-center justify-center h-64">
        <Loader2 size={20} className="animate-spin text-ink-muted" />
      </div>
    )
  }

  return (
    <div>
      <style>{"@keyframes modalIn { from { opacity:0; transform:scale(0.95) translateY(4px); } to { opacity:1; transform:scale(1) translateY(0); } }"}</style>

      {sortKey !== 'manual' && <button onClick={() => setSortKey('manual')} className="mb-3 text-xs text-blue-400">{tr("Manual order")}</button>}
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="workspace-title text-ink-primary">{tr("Asset Inventory")}</h1>
          <p className="text-xs text-ink-muted mt-0.5 font-mono">{assets.length}  {tr("assets ·")} <span className="text-green-400">{onlineCount}  {tr('asset-status-online')}</span> · {assets.filter(a => a.status === 'offline').length}  {tr('asset-status-offline')}</p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {currentOrg && canWrite('assets') && <button
            className="flex items-center gap-2 rounded-lg border border-edge-default bg-navy-800 p-2 text-xs text-ink-secondary hover:bg-navy-700"
            onClick={() => {
              const ids = selected.size ? [...selected] : filtered.map(a => a.id)
              try {
                sessionStorage.setItem('stocktake:' + currentOrg.id, JSON.stringify({
                  ids: selected.size || query || typeFilter !== 'All' || statusFilter !== 'All' || criticality !== 'All' || place.startsWith(':') ? ids : [], selected: !!selected.size,
                  location: place.startsWith('=') ? locationId : place === '-' ? '-' : '',
                }))
              } catch { /* The full location picker is available without storage. */ }
              navigate('stocktake')
            }}><ClipboardCheck size={16}/>{tr('Stocktake')}</button>}
          {!!selected.size && <LabelButton devices={assets.filter(a => selected.has(a.id))} />}
        <button
          onClick={openCreate}
          disabled={!canWrite('assets')}
          className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-500 hover:bg-blue-400 active:scale-95 text-white text-sm font-medium transition-all"
          style={{ boxShadow: '0 1px 12px rgba(37,99,235,0.3)' }}
        >
          <Plus size={15} />  {tr("Add Asset")} </button>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
        {currentOrg && <AssetLocations key={currentOrg.id} org={currentOrg.id} selected={selected} filter={place}
            onFilter={(value, id) => { setLocationId(id ?? ''); setPlace(value); setPage(1); setSelected(new Set()) }} />}
        <section className="min-w-0 lg:col-start-2">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 flex-1 wrap-anywhere text-sm font-semibold text-ink-primary">
              {place === '-' ? tr('Without a location link') : place.slice(1) || tr('All locations')}
              <span className="ml-2 font-mono text-xs text-ink-muted">{filtered.length}</span>
            </h2>
            {!!place && !selected.size && !!filtered.length && <LabelButton devices={filtered} />}
            <div className="flex rounded-lg border border-edge-default p-1">
              {views.map(([name, Icon]) => <button key={name} aria-pressed={view === name}
                aria-label={tr(name)} title={tr(name)} onClick={() => { if (view !== name) { setView(name); setPage(1) } }}
                className={'rounded-md p-2 ' + (name === 'Table' ? 'hidden md:block ' : '') +
                  (view === name ? 'bg-blue-500/15 text-ink-link' : 'text-ink-muted hover:bg-navy-700')}>
                <Icon size={16}/>
              </button>)}
            </div>
          </div>
      {/* Toolbar */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
          <input value={query} onChange={e => { setQuery(e.target.value); setPage(1) }}
            placeholder={tr("Search name, IP, location, owner…")}
            className="w-full pl-8 pr-3 py-2 rounded-lg bg-navy-800 border border-edge-default text-ink-primary text-xs placeholder:text-ink-muted focus:border-blue-500 focus:outline-none transition-colors" />
          {query && <button onClick={() => setQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary transition-colors"><X size={12} /></button>}
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Filter size={13} className="text-ink-muted" />
          <select aria-label={tr("Type")} value={typeFilter} onChange={e => { setTypeFilter(e.target.value); setPage(1) }}
            className="px-2.5 py-2 rounded-lg bg-navy-800 border border-edge-default text-ink-secondary text-xs focus:outline-none focus:border-blue-500 cursor-pointer">
            <option value="All">{tr("All")}</option>
            {ASSET_TYPES.filter(t => t !== 'PatchPanel' || assets.some(a => a.type === t)).map(t => <option key={t} value={t}>{tr(t)}</option>)}
          </select>
          <select aria-label={tr("Status")} value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1) }}
            className="px-2.5 py-2 rounded-lg bg-navy-800 border border-edge-default text-ink-secondary text-xs focus:outline-none focus:border-blue-500 cursor-pointer">
            <option value="All">{tr("All")}</option>
            {ASSET_STATUSES.map(s => <option key={s} value={s}>{tr('asset-status-' + s)}</option>)}
          </select>
          <select aria-label={tr('Criticality')} value={criticality} onChange={e => { setCriticality(e.target.value); setPage(1) }}
            className="rounded-lg border border-edge-default bg-navy-800 px-2.5 py-2 text-xs text-ink-secondary">
            <option value="All">{tr('All criticality levels')}</option>
            {CRITICALITIES.map(level => <option key={level} value={level}>{tr('criticality-' + level)}</option>)}
          </select>
        </div>

        {selected.size > 0 && (
          <div className="ml-auto flex items-center gap-2">
            <span hidden data-context-clear-native="" onClick={() => setSelected(new Set())} />
            <span className="text-xs text-ink-muted font-mono">{selected.size}  {tr("selected")}</span>
            <button
              data-context-bulk-action="assets" data-context-bulk-count={selected.size} data-context-action={tr("Delete selected")}
              onClick={handleBulkDelete}
              disabled={bulkDeleting || Array.from(selected).some(id => !canWrite('assets', id))}
              className="px-2.5 py-1.5 rounded-lg bg-red-500/10 text-red-400 text-xs hover:bg-red-500/20 border border-red-500/20 transition-colors flex items-center gap-1.5 disabled:opacity-50">
              {bulkDeleting ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}  {tr("Delete selected")} </button>
          </div>
        )}
      </div>

      {organized && links === null && <p role="alert" className="mb-3 text-sm text-amber-400">
        {tr('Failed to load relations.')} <button className="underline" onClick={() => { setLinks(undefined); setAttempt(n => n + 1) }}>{tr('Retry')}</button>
      </p>}
      <div className={view === 'Table' ? 'md:hidden' : ''}>
        <div className={organized ? 'grid gap-2' : 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-3'}>
        {organized && orgId && links === undefined ? <p role="status" className="text-sm text-ink-muted">{tr('Loading…')}</p> : paged.length === 0 ? (
          <div className="py-12 text-center">
            <Server size={28} className="text-ink-muted mx-auto mb-3 opacity-40" />
            <p className="text-sm text-ink-muted">{tr("No assets match your filter")}</p>
            <button onClick={() => { setQuery(''); setTypeFilter('All'); setStatusFilter('All'); setCriticality('All'); setPlace('') }} className="text-xs text-blue-400 hover:text-blue-300 mt-2 transition-colors">{tr("Clear filters")}</button>
          </div>
        ) : rows.map(({ asset, depth, parent, mounted }) => (
          <div key={asset.id} {...contextItem("assets", asset.id, asset.name)} data-context-native-selected={selected.has(asset.id) || undefined} style={depth ? { marginInlineStart: `min(${depth * 1.75}rem, 22%)` } : undefined}
            className={'bg-navy-800 border border-edge-subtle rounded-xl flex flex-col transition-colors hover:border-blue-500/60 wrap-anywhere ' +
              (organized ? 'p-3 gap-1 sm:flex-row sm:items-center sm:gap-3 ' : 'p-4 gap-3 ') +
              (depth ? 'border-l-2 border-l-blue-500/50' : '')}>
            {parent && <CornerDownRight aria-hidden size={16} className="hidden shrink-0 text-ink-link sm:block"/>}
            <div className="flex-1 min-w-0">
              {canWrite('assets', asset.id) && <input type="checkbox" className="float-left mr-2 mt-1" aria-label={asset.name} checked={selected.has(asset.id)} data-context-toggle-native="" onChange={() => toggleSelect(asset.id)} />}
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="rounded-lg bg-blue-500/10 p-2 text-ink-link"><AssetIcon type={asset.type} size={20}/></span>
                <button data-context-action={tr("View")} onClick={() => navigate('asset-detail', asset.id)} className="min-w-0 flex-1 text-left text-ink-link font-semibold text-sm hover:underline"><CommentCount resource="assets" recordId={asset.id} /><RecordIndex index={asset.sortIndex} />{asset.name}</button>
                {numbers.has(asset.id) && <span className="block text-xs text-ink-muted wrap-anywhere">{numbers.get(asset.id)}</span>}
                <AssetStatusBadge status={asset.status} />
              </div>
              {organized ? <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-secondary">
                {parent && <span className="text-ink-link">{tr(mounted ? 'Mounted in' : 'Runs on')} · {parent.name}</span>}
                <span>{tr(asset.type)}</span>
                {asset.ip && <span className="font-mono">{asset.ip}</span>}
                {asset.location && <span>{asset.location}</span>}
                {asset.owner && <span>{asset.owner}</span>}
              </div> : <>
                <p className="text-xs font-mono text-ink-secondary">{asset.ip} · {asset.location}</p>
                <p className="text-xs text-ink-muted mt-1">{tr(asset.type)} · {asset.owner}</p>
              </>}
              <Criticality asset={asset} />
            </div>
            <div className={'flex items-center gap-1 border-edge-subtle ' + (organized ? 'sm:border-l sm:pl-2' : 'border-t pt-2')}>
              <LabelButton compact devices={[asset]} /><span className="flex-1" />
              <button data-context-action={tr(asset.starred ? "Unstar" : "Star")} disabled={!canWrite('assets', asset.id)} onClick={() => toggleStarAsset(asset.id)}
                className={`p-2 rounded-md transition-colors ${asset.starred ? 'text-yellow-400' : 'text-ink-muted'}`}>
                <Star size={14} fill={asset.starred ? 'currentColor' : 'none'} />
              </button>
              <button data-context-action={tr("Edit")} disabled={!canWrite('assets', asset.id)} onClick={() => setEditAsset(asset)} className="p-2 rounded-md text-ink-muted hover:text-ink-primary transition-colors disabled:opacity-40"><Edit2 size={14} /></button>
              <button data-context-action={tr("Delete")} data-context-danger="true" disabled={!canWrite('assets', asset.id)} onClick={() => setDeleteTarget(asset)} className="p-2 rounded-md text-ink-muted hover:text-red-400 transition-colors disabled:opacity-40"><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
        </div>
      </div>

      {/* Desktop table */}
      <div className={view !== 'Table' ? 'hidden' : 'hidden md:block bg-navy-800 border border-edge-subtle rounded-xl overflow-hidden'}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-edge-subtle bg-navy-900/50">
                <th className="pl-4 pr-2 py-3 w-8">
                  <div onClick={() => allSelected ? setSelected(new Set()) : setSelected(new Set(paged.filter(a => canWrite('assets', a.id)).map(a => a.id)))}
                    className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition-all ${allSelected ? 'bg-blue-500 border-blue-500' : 'border-edge-strong hover:border-blue-500/50'}`}>
                    {allSelected && <svg width="10" height="8" viewBox="0 0 10 8" fill="none"><path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                  </div>
                </th>
                {[
                  { k: 'name' as SortKey, label: 'Name' },
                  { k: 'type' as SortKey, label: 'Type' },
                  { k: 'status' as SortKey, label: 'Status' },
                  { k: 'location' as SortKey, label: 'Location' },
                  { k: 'owner' as SortKey, label: 'Owner' },
                  { k: 'updatedAt' as SortKey, label: 'Updated' },
                ].map(col => (
                  <th key={col.k} onClick={() => sort(col.k)}
                    className="px-3 py-3 text-left font-medium text-ink-muted cursor-pointer hover:text-ink-secondary transition-colors select-none whitespace-nowrap">
                    <span className="flex items-center gap-1">{tr(col.label)} <SortIcon k={col.k} /></span>
                  </th>
                ))}
                <th className="px-3 py-3 text-right font-medium text-ink-muted w-28">{tr("Actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-edge-subtle">
              {paged.length === 0 ? (
                <tr><td colSpan={8} className="py-16 text-center">
                  <Server size={28} className="text-ink-muted mx-auto mb-3 opacity-40" />
                  <p className="text-sm text-ink-muted">{tr("No assets match your filter")}</p>
                  <button onClick={() => { setQuery(''); setTypeFilter('All'); setStatusFilter('All'); setCriticality('All'); setPlace('') }} className="text-xs text-blue-400 hover:text-blue-300 mt-2 transition-colors">{tr("Clear filters")}</button>
                </td></tr>
              ) : paged.map(asset => (
                <tr key={asset.id} {...contextItem("assets", asset.id, asset.name)} data-context-native-selected={selected.has(asset.id) || undefined} className={`group hover:bg-navy-700/50 transition-colors ${selected.has(asset.id) ? 'bg-blue-500/5' : ''}`}>
                  <td className="pl-4 pr-2 py-3">
                    <input type="checkbox" className="size-4 accent-blue-500" aria-label={asset.name} checked={selected.has(asset.id)}
                      disabled={!canWrite('assets', asset.id)} data-context-toggle-native={canWrite('assets', asset.id) || undefined}
                      onChange={() => toggleSelect(asset.id)} />
                  </td>
                  <td className="px-3 py-3">
                    <button data-context-action={tr("View")} onClick={() => navigate('asset-detail', asset.id)} className="font-mono text-ink-link hover:text-blue-300 font-medium transition-colors"><CommentCount resource="assets" recordId={asset.id} /><RecordIndex index={asset.sortIndex} />{asset.name}</button>
                {numbers.has(asset.id) && <span className="block text-xs text-ink-muted wrap-anywhere">{numbers.get(asset.id)}</span>}
                    <p className="text-ink-muted font-mono mt-0.5 text-[10px]">{asset.ip}</p>
                  </td>
                  <td className="px-3 py-3">
                    <span className="flex items-center gap-1.5 text-ink-secondary">
                      <span className="text-ink-muted"><AssetIcon type={asset.type} /></span>{tr(asset.type)}
                    </span>
                  </td>
                  <td className="px-3 py-3"><AssetStatusBadge status={asset.status} /><Criticality asset={asset} /></td>
                  <td className="px-3 py-3 text-ink-secondary font-mono">{asset.location}</td>
                  <td className="px-3 py-3 text-ink-secondary">{asset.owner}</td>
                  <td className="px-3 py-3 text-ink-muted font-mono">{asset.updatedAt}</td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-end gap-0.5">
                      <LabelButton compact devices={[asset]} />
                      <button data-context-action={tr(asset.starred ? "Unstar" : "Star")} disabled={!canWrite('assets', asset.id)} onClick={() => toggleStarAsset(asset.id)} title={asset.starred ? tr("Unstar") : tr("Star")}
                        className={`p-1.5 rounded-md transition-colors ${asset.starred ? 'text-yellow-400' : 'text-ink-muted hover:text-yellow-400'} hover:bg-navy-600`}>
                        <Star size={13} fill={asset.starred ? 'currentColor' : 'none'} />
                      </button>
                      <button data-context-action={tr("View")} onClick={() => navigate('asset-detail', asset.id)} title={tr("View")} className="p-1.5 rounded-md hover:bg-navy-600 text-ink-muted hover:text-blue-400 transition-colors"><Eye size={13} /></button>
                      <button data-context-action={tr("Edit")} disabled={!canWrite('assets', asset.id)} onClick={() => setEditAsset(asset)} title={tr("Edit")} className="p-1.5 rounded-md hover:bg-navy-600 text-ink-muted hover:text-ink-primary transition-colors disabled:opacity-40"><Edit2 size={13} /></button>
                      <button data-context-action={tr("Delete")} data-context-danger="true" disabled={!canWrite('assets', asset.id)} onClick={() => setDeleteTarget(asset)} title={tr("Delete")} className="p-1.5 rounded-md hover:bg-navy-600 text-ink-muted hover:text-red-400 transition-colors disabled:opacity-40"><Trash2 size={13} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          <label className="inline-flex items-center gap-2 text-xs text-ink-secondary">
            {tr('Per page')}
            <select className="rounded-lg border border-edge-default bg-navy-800 px-2 py-1.5 text-ink-primary"
              value={pageSize} onChange={event => paginate([1, Number(event.target.value)])}>
              {pageSizes.map(size => <option key={size}>{size}</option>)}
            </select>
          </label>
          <span className="text-[11px] font-mono text-ink-muted">
            {filtered.length === 0 ? tr("No results") : tr("{{value1}}–{{value2}} of {{value3}}", { value1: (safePage - 1) * pageSize + 1, value2: Math.min(safePage * pageSize, filtered.length), value3: filtered.length })}
          </span>
          <div className="flex items-center gap-1">
            <button onClick={() => setPage(safePage - 1)} aria-label={tr('Previous page')} disabled={safePage === 1} className="p-1.5 rounded-md text-ink-muted hover:text-ink-primary hover:bg-navy-700 disabled:opacity-30 transition-colors"><ChevronLeft size={14} /></button>
            {Array.from({ length: Math.min(pages, 5) }, (_, i) => i + Math.max(1, Math.min(safePage - 2, pages - 4))).map(p => (
              <button key={p} aria-current={p === safePage ? 'page' : undefined} onClick={() => setPage(p)} className={`w-7 h-7 rounded-md text-[11px] font-mono transition-colors ${p === safePage ? 'bg-blue-500 text-white' : 'text-ink-muted hover:text-ink-primary hover:bg-navy-700'}`}>{p}</button>
            ))}
            <button onClick={() => setPage(safePage + 1)} aria-label={tr('Next page')} disabled={safePage >= pages} className="p-1.5 rounded-md text-ink-muted hover:text-ink-primary hover:bg-navy-700 disabled:opacity-30 transition-colors"><ChevronRight size={14} /></button>
          </div>
      </div>

        </section>
      </div>

      {/* Modals */}
      {createOpen && canWrite('assets') && (
        <AssetForm defaultLocation={place.startsWith('=') ? locationId : undefined}
          onSave={async data => { await addAsset(data); closeCreate() }}
          onClose={closeCreate}
        />
      )}
      {editAsset && (
        <AssetForm
          initial={editAsset}
          onSave={async data => { await updateAsset({ ...editAsset, ...data }); setEditAsset(null) }}
          onClose={() => setEditAsset(null)}
        />
      )}
      {deleteTarget && (
        <DeleteConfirm
          name={deleteTarget.name} portData={!!deleteTarget.ports?.length || !!deleteTarget.panels?.length}
          onConfirm={async () => { await deleteAsset(deleteTarget.id); setDeleteTarget(null) }}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  )
}
