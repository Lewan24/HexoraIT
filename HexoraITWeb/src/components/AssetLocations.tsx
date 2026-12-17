import { useRef, useState, type ReactNode } from 'react'
import { Building2, ChevronDown, ChevronRight, MapPin, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { assetsApi } from '../api/resources'
import type { AssetLocation } from '../api/types'
import { useApp } from '../context/useApp'
import { tr } from '../i18n'
import { useLocations } from '../lib/useLocations'

const field = 'w-full min-w-0 rounded-lg border border-edge-default bg-navy-800 p-2.5 text-sm text-ink-primary focus:border-blue-500'
const button = 'inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors disabled:opacity-50'
const action = button + ' bg-blue-500 text-white hover:bg-blue-400'
const secondary = button + ' border border-edge-default bg-navy-800 text-ink-secondary hover:bg-navy-700'

interface Props {
  org: string
  selected: Set<string>
  filter: string
  onFilter: (value: string, id?: string) => void
}

export default function AssetLocations({ org, selected, filter, onFilter }: Props) {
  const { assets, canWrite, moveAssets, reloadAssets } = useApp()
  const { places = [], failed, refresh } = useLocations(org)
  const dialog = useRef<HTMLDialogElement>(null)
  const [mode, setMode] = useState<'browse' | 'move' | 'add' | 'rename' | 'delete'>('browse')
  const [current, setCurrent] = useState('')
  const [visible, setVisible] = useState(true)
  const [collapsed, setCollapsed] = useState(new Set<string>())
  const [query, setQuery] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const rows = assets.filter(a => selected.has(a.id))
  const place = places.find(p => p.id === current)
  const counts = new Map<string, number>()
  const legacy = new Map<string, number>()
  const branches = new Map<string, AssetLocation[]>()
  for (const p of places) {
    const parent = p.parentId ?? ''
    if (!branches.has(parent)) branches.set(parent, [])
    branches.get(parent)!.push(p)
  }
  let unmapped = 0
  for (const a of assets) {
    if (!a.locationId) {
      unmapped++
      if (a.location) legacy.set(a.location, (legacy.get(a.location) ?? 0) + 1)
    } else {
      const parts = a.location.split(' › ')
      while (parts.length) {
        const path = parts.join(' › ')
        counts.set(path, (counts.get(path) ?? 0) + 1)
        parts.pop()
      }
    }
  }
  const moving = mode === 'move'
  const editing = mode === 'add' || mode === 'rename'
  const writable = canWrite('assets')
  const label = current === '-' ? tr('Without a location link') : current.startsWith(':') ? current.slice(1) : place?.path ?? tr('All locations')
  const value = place ? '=' + place.path : current
  const total = place ? counts.get(place.path) ?? 0 : current === '-' ? unmapped : current ? legacy.get(current.slice(1)) : assets.length
  function select(id: string) {
    setCurrent(id)
    setError('')
    if (!moving) setMode('browse')
  }
  function open(move: boolean) {
    setMode(move ? 'move' : 'browse')
    setCurrent(move ? '' : places.find(p => '=' + p.path === filter)?.id ?? (filter.startsWith('=') ? '' : filter))
    setError('')
    setQuery('')
    refresh()
    dialog.current?.showModal()
  }
  function show(key: string) {
    onFilter(key, place?.id)
    dialog.current?.close()
  }
  async function save() {
    setBusy(true)
    setError('')
    try {
      if (moving) {
        if (!place && current !== '-') return
        await moveAssets(rows.map(a => a.id), place?.id ?? null)
        show(value)
        return
      }
      if (mode === 'add') {
        const created = await assetsApi.createLocation(org, name.trim(), place?.id ?? null)
        setCurrent(created.id)
        setCollapsed(new Set())
      } else if (place && mode === 'rename') {
        await assetsApi.renameLocation(org, place.id, name.trim())
        await reloadAssets()
        if (filter.startsWith('=')) onFilter('')
      } else if (place && mode === 'delete') {
        await assetsApi.deleteLocation(org, place.id)
        setCurrent(place.parentId ?? '')
        if (filter === value) onFilter('')
      }
      setQuery('')
      refresh()
      setMode('browse')
    } catch (e) {
      setError(e && typeof e === 'object' && 'status' in e && e.status === 409
        ? tr(mode === 'delete' ? 'Location in use' : 'Location name taken') : tr('Location operation failed'))
    } finally { setBusy(false) }
  }
  const active = places.find(p => '=' + p.path === filter)?.id ?? filter
  function browse(id: string) {
    const target = places.find(p => p.id === id)
    onFilter(target ? '=' + target.path : id, target?.id)
    if (window.matchMedia('(max-width: 1023px)').matches) setVisible(false)
  }
  function row(id: string, title: string, count: number, icon?: ReactNode, inline = false) {
    const pressed = (inline ? active : current) === id
    return <button type="button" aria-pressed={pressed} onClick={() => inline ? browse(id) : select(id)}
      className={'flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2.5 text-left text-xs transition-colors ' +
        (pressed ? 'bg-blue-500/15 font-medium text-ink-link' : 'text-ink-secondary hover:bg-navy-700')}>
      {icon}<span className="min-w-0 flex-1 wrap-anywhere">{title}</span>
      <span className="text-xs tabular-nums text-ink-muted">{count}</span>
    </button>
  }
  function tree(parent: string, inline = false): ReactNode {
    return branches.get(parent)?.map(p => {
      const children = branches.has(p.id)
      const expanded = !collapsed.has(p.id)
      return <div key={p.id}>
        <div className="flex items-center">
          {children ? <button type="button" aria-label={p.name} aria-expanded={expanded} className="p-2 text-ink-muted hover:text-ink-primary"
            onClick={() => { const next = new Set(collapsed); if (expanded) next.add(p.id); else next.delete(p.id); setCollapsed(next) }}>
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button> : <span className="w-7 shrink-0" />}
          {row(p.id, p.name, counts.get(p.path) ?? 0, p.parentId ? <MapPin size={14} /> : <Building2 size={15} />, inline)}
        </div>
        {children && expanded && <div className="ml-3.5 border-l border-edge-default">{tree(p.id, inline)}</div>}
      </div>
    })
  }
  function descriptions(inline: boolean) {
    return !!legacy.size && <details className="border-t border-edge-default">
          <summary className="cursor-pointer p-3 text-xs text-ink-muted">{tr('Previous descriptions')}</summary>
          {[...legacy].map(([key, count]) => <div key={key} className="flex">{row(':' + key, key, count, null, inline)}</div>)}
        </details>
  }
  const matches = places.filter(p => p.path.toLowerCase().includes(query.trim().toLowerCase()))
  return <>
    <aside className="min-w-0 self-start rounded-xl border border-edge-default bg-navy-900/40 p-2 text-ink-primary">
      <div className="flex items-center gap-1">
        <button className={button + ' flex-1 justify-start'} aria-expanded={visible} onClick={() => setVisible(!visible)}>
          {visible ? <ChevronDown size={16}/> : <ChevronRight size={16}/>} {tr('Locations')}
        </button>
        <button className={secondary} onClick={() => open(false)}><MapPin size={15} />{tr('Manage locations')}</button>
      </div>
      {visible && <div className="mt-2 max-h-[42dvh] overflow-y-auto border-t border-edge-default pt-2 lg:max-h-[65dvh]">
        {failed && <p role="alert" className="p-2 text-xs text-red-400">{tr('Location operation failed')}</p>}
        <div className="flex">{row('', tr('All locations'), assets.length, <Building2 size={16}/>, true)}</div>
        {tree('', true)}
        <div className="flex">{row('-', tr('Without a location link'), unmapped, <MapPin size={16}/>, true)}</div>
        {descriptions(true)}
      </div>}
      {!!rows.length && <button className={action + ' mt-2 w-full'} onClick={() => open(true)}>{tr('Move to location')} ({rows.length})</button>}
    </aside>
    <dialog ref={dialog} onCancel={e => { if (busy) e.preventDefault() }} aria-labelledby="locations-title"
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-auto rounded-2xl border border-edge-default bg-navy-800 text-ink-primary shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm">
      <header className="flex items-center justify-between border-b border-edge-default px-5 py-3">
        <h2 id="locations-title" className="flex items-center gap-2 text-base font-semibold"><MapPin size={18} className="text-ink-link" />
          {tr(moving ? 'Move to location' : 'Locations')}</h2>
        <button className="rounded-lg p-2 hover:bg-navy-700" disabled={busy} aria-label={tr('Close')} onClick={() => dialog.current?.close()}><X size={18} /></button>
      </header>
      <fieldset disabled={busy} className="grid min-w-0 sm:grid-cols-[46%_1fr]">
        <div className="min-w-0 border-b border-edge-default bg-navy-900/40 p-3 sm:border-r sm:border-b-0">
          <div className="relative mb-2"><Search size={15} className="absolute left-3 top-3 text-ink-muted" />
            <input type="search" aria-label={tr('Find location')} placeholder={tr('Find location')} className={field + ' pl-9'}
              value={query} onChange={e => setQuery(e.target.value)} />
          </div>
          <div className="h-[26dvh] overflow-y-auto sm:h-80">
            {failed && <p role="alert" className="p-2 text-xs text-red-400">{tr('Location operation failed')}</p>}
            {query ? matches.length ? matches.map(p => <div key={p.id} className="flex">{row(p.id, p.path, counts.get(p.path) ?? 0)}</div>)
              : <p className="p-2 text-xs text-ink-muted">{tr('No records found.')}</p> : <>
              {!moving && <div className="flex">{row('', tr('All locations'), assets.length)}</div>}
              <div className="flex">{row('-', tr(moving ? 'No location' : 'Without a location link'), unmapped)}</div>
              {tree('')}
              {!moving && descriptions(false)}
            </>}
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-4 p-5">
          <div>
            <p className="mb-1 text-xs text-ink-muted">{tr(moving ? 'Move to location' : 'Location')}</p>
            <h3 className="wrap-anywhere text-base font-semibold">{moving && !current ? tr('Select a destination') : moving && current === '-' ? tr('No location') : label}</h3>
          </div>
          {moving ? <>
            <ul className="max-h-44 divide-y divide-edge-default overflow-auto text-xs">
              {rows.map(a => <li key={a.id} className="wrap-anywhere py-2">{a.name}
                <p className="mt-1 text-ink-muted">{a.location || '—'} → {place?.path ?? '—'}</p></li>)}
            </ul>
            <button className={action + ' mt-auto'} disabled={(!place && current !== '-') || rows.length > 200 || rows.some(a => !canWrite('assets', a.id))}
              onClick={save}>{tr('Confirm move')} ({rows.length}/200)</button>
          </> : editing || mode === 'delete' ? <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save() }}>
            {editing ? <label className="block text-xs text-ink-secondary">{tr(mode === 'rename' ? 'Rename location' : 'Location name')}
              <input autoFocus required maxLength={96} className={field + ' mt-2'} value={name} onChange={e => setName(e.target.value)} /></label>
              : <p className="text-sm">{tr('Delete empty location?')}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondary} onClick={() => select(current)}>{tr('Cancel')}</button>
              <button type="submit" className={mode === 'delete' ? button + ' bg-red-500 text-white' : action}
                disabled={editing && (!name.trim() || name.includes('›'))}>{tr(mode === 'delete' ? 'Delete' : 'Save Changes')}</button>
            </div>
          </form> : <>
            <p className="text-sm tabular-nums text-ink-secondary">{tr('Asset Inventory')} · {total ?? 0}</p>
            {writable && <div className="flex flex-col items-start gap-2">
              {(!current || place || current === '-' || current.startsWith(':')) && (!place || place.path.split(' › ').length < 5) && <button className={secondary} onClick={() => { setName(''); setMode('add') }}>
                <Plus size={14} />{tr(place ? 'Add child location' : 'Add location')}</button>}
              {place && <>
                <button className={secondary} onClick={() => { setName(place.name); setMode('rename') }}><Pencil size={14} />{tr('Rename location')}</button>
                <button className={button + ' text-red-400'} disabled={!!total || branches.has(place.id)} onClick={() => setMode('delete')}><Trash2 size={14} />{tr('Delete location')}</button>
              </>}
            </div>}
            <button className={action + ' mt-auto'} disabled={!!current && !place && current !== '-' && !current.startsWith(':')} onClick={() => show(value)}>{tr('Show assets')}</button>
          </>}
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        </div>
      </fieldset>
    </dialog>
  </>
}
