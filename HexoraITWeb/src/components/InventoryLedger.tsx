import { CommentCount, Discussion } from './Discussion'
import { useState, type FormEvent } from 'react'
import { BookOpenText, History, Plus, Search, X } from 'lucide-react'
import { inventoryApi } from '../api/resources'
import { ApiError } from '../api/errors'
import type { InventoryEntry, InventoryRevision, InventoryValues } from '../api/types'
import { money } from '../lib/inventoryMoney'
import { useApp } from '../context/useApp'
import { locale, tr, useLocale } from '../i18n'
import { useDialogFocus } from '../lib/useDialogFocus'
import { useWorkspaceRecord } from '../lib/workspaceHistory'
import AssetPicker from './AssetPicker'
import LinkedAsset from './LinkedAsset'
import RecordIndex from './RecordIndex'

const input = 'mt-1 block w-full min-w-0 rounded-lg border border-edge-default bg-navy-700 p-2.5 text-sm text-ink-primary focus-visible:outline-blue-400'
const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-edge-default px-3 py-2 text-sm hover:bg-navy-700 disabled:opacity-50'
const primary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white hover:bg-blue-400 disabled:opacity-50'
const date = (d: string | null) => d ? new Date(d).toLocaleDateString(locale(), { timeZone: 'UTC' }) : '—'
const total = (e: InventoryValues) => e.unitValue == null ? null : e.quantity * e.unitValue
const empty: InventoryValues = { number: '', name: '', quantity: 1, unitValue: null, receivedOn: null, fields: [], assetIds: [] }

function values(e: InventoryValues, names: Map<string, string>) {
  return new Map([
    [tr('Inventory number'), e.number], [tr('Equipment name'), e.name], [tr('Received on'), date(e.receivedOn)],
    [tr('Quantity'), String(e.quantity)], [tr('Unit value'), money(e.unitValue)], [tr('Total value'), money(total(e))],
    [tr('Linked Assets'), e.assetIds.map(id => names.get(id)).filter(Boolean).join(', ')],
    ...e.fields.map(f => ['+ ' + f.label, f.value] as [string, string]),
  ])
}

function LedgerDialog({ entry, close, saved }: { entry?: InventoryEntry; close: () => void; saved: (id: string) => void }) {
  const { currentOrg, inventory, assets, canRead, canWrite, reloadInventory } = useApp()
  const ref = useDialogFocus()
  const [editing, setEditing] = useState(!entry)
  const [draft, setDraft] = useState<InventoryValues>(entry ?? empty)
  const [assetIds, setAssetIds] = useState(entry?.assetIds ?? empty.assetIds)
  const [history, setHistory] = useState<InventoryRevision[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const writable = canWrite('inventory', entry?.id)
  const linked = assets.filter(a => entry?.assetIds.includes(a.id) && canRead('assets', a.id))
  const names = new Map(assets.filter(a => canRead('assets', a.id)).map(a => [a.id, a.name]))
  const taken = new Set(inventory.filter(e => e.id !== entry?.id).flatMap(e => e.assetIds))
  const templates = inventory.filter(e => e.fields.length > 0 && e.id !== entry?.id)
  const set = (patch: Partial<InventoryValues>) => setDraft(old => ({ ...old, ...patch }))
  const editField = (index: number, patch: Partial<InventoryValues['fields'][number]>) =>
    set({ fields: draft.fields.map((f, i) => i === index ? { ...f, ...patch } : f) })
  const cancel = () => {
    if (busy) return
    if (editing && (draft !== (entry ?? empty) || assetIds !== (entry ?? empty).assetIds)
        && !window.confirm(tr('Discard unsaved changes?'))) return
    if (!editing || !entry) { close(); return }
    setDraft(entry)
    setAssetIds(entry.assetIds)
    setError('')
    setEditing(false)
  }
  const run = async (fn: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError('')
    try { await fn() }
    catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? tr('Number or device already assigned, or this entry changed. Reload and check links.') :
        e instanceof ApiError && e.status === 400 ? tr('Check the quantity, links and field names.') : tr('Inventory action failed.'))
    } finally { setBusy(false) }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!currentOrg || !writable) return
    if (assetIds.length > draft.quantity || new Set(draft.fields.map(f => f.label.trim().toUpperCase())).size !== draft.fields.length) {
      setError(tr('Check the quantity, links and field names.'))
      return
    }
    void run(async () => {
      const { name, number, receivedOn, quantity, unitValue, fields } = draft
      const data = { name, number, receivedOn, quantity, unitValue, fields, assetIds }
      const id = entry ? await inventoryApi.update(currentOrg.id, entry.id, { ...data, version: entry.version }) :
        await inventoryApi.create(currentOrg.id, data)
      await reloadInventory()
      setHistory(undefined)
      setEditing(false)
      saved(id)
    })
  }
  const loadHistory = () => run(async () => {
    if (!entry) return
    const rows = await inventoryApi.history(entry.id, 1 + (history?.length ?? 0) / 20)
    setHistory([...(history ?? []), ...rows])
  })
  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm"
    onKeyDown={e => { if (e.key === 'Escape') cancel() }} onClick={e => { if (e.target === e.currentTarget) cancel() }}>
    <div role="dialog" aria-modal="true" aria-labelledby="ledger-title" tabIndex={-1} ref={ref}
      className="flex max-h-[92dvh] w-full max-w-3xl flex-col rounded-2xl border border-edge-default bg-navy-800 text-ink-primary shadow-xl">
      <header className="flex items-center justify-between gap-3 border-b border-edge-default p-4">
        <h2 id="ledger-title" className="min-w-0 text-lg font-semibold wrap-anywhere">{entry ? entry.number + ' · ' + entry.name : tr('New inventory entry')}</h2>
        <button className={button} aria-label={tr('Close')} disabled={busy} onClick={cancel}><X size={16} /></button>
      </header>
      <div className="min-h-0 overflow-y-auto p-4 sm:p-6">
        {editing ? <form id="ledger-form" onSubmit={submit}>
          <fieldset className="min-w-0 space-y-4 text-xs text-ink-secondary" disabled={busy}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>{tr('Inventory number')} *<input required maxLength={100} pattern=".*\S.*" className={input} value={draft.number} onChange={e => set({ number: e.target.value })} /></label>
              <label>{tr('Equipment name')} *<input required maxLength={200} pattern=".*\S.*" className={input} value={draft.name} onChange={e => set({ name: e.target.value })} /></label>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label>{tr('Received on')}<input type="date" className={input} value={draft.receivedOn ?? ''} onChange={e => set({ receivedOn: e.target.value || null })} /></label>
              <label>{tr('Unit value')}<input type="number" step="0.01" min="0" max="9999999999.99" className={input} value={draft.unitValue ?? ''} onChange={e => set({ unitValue: e.target.value === '' ? null : Number(e.target.value) })} /></label>
              <label>{tr('Quantity')} *<input type="number" required min="1" max="1000000" className={input} value={draft.quantity || ''} onChange={e => set({ quantity: Number(e.target.value) })} /></label>
            </div>
            <p className="text-right text-sm">{tr('Total value')} · <strong className="text-ink-primary tabular-nums">{money(total(draft))}</strong></p>
            <div className="space-y-3 rounded-xl border border-edge-default p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">{tr('Additional fields')}</h3>
                <button type="button" className={button} disabled={draft.fields.length >= 40} onClick={() => set({ fields: [...draft.fields, { label: '', value: '' }] })}><Plus size={14} />{tr('Add field')}</button>
              </div>
              {!!templates.length && <select className={input} value="" aria-label={tr('Copy field names from another entry')} onChange={e => {
                const source = templates.find(x => x.id === e.target.value)
                const existing = new Set(draft.fields.map(f => f.label.trim().toLowerCase()))
                if (source) set({ fields: [...draft.fields, ...source.fields.filter(f => !existing.has(f.label.toLowerCase())).map(f => ({ label: f.label, value: '' }))].slice(0, 40) })
              }}>
                <option value="">{tr('Copy field names from another entry')}</option>
                {templates.map(e => <option key={e.id} value={e.id}>{e.number} · {e.name}</option>)}
              </select>}
              {draft.fields.map((f, index) => <div key={index} className="grid grid-cols-[1fr_auto] items-end gap-2 sm:grid-cols-[1fr_2fr_auto]">
                <label className="col-span-2 sm:col-span-1">{tr('Field name')}<input className={input} maxLength={80} required pattern=".*\S.*" value={f.label} onChange={e => editField(index, { label: e.target.value })} /></label>
                <label>{tr('Field value')}<input className={input} maxLength={1000} value={f.value} onChange={e => editField(index, { value: e.target.value })} /></label>
                <button className={button} type="button" aria-label={tr('Remove field')} onClick={() => set({ fields: draft.fields.filter((_, i) => i !== index) })}><X size={14} /></button>
              </div>)}
            </div>
            <AssetPicker assetIds={assetIds} setAssetIds={setAssetIds} busy={busy} options={assets.filter(a => !taken.has(a.id))} />
            <p>{tr('Each device can belong to one entry. Linked devices cannot exceed quantity.')}</p>
          </fieldset>
        </form> : entry && <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 text-sm">{[...values(entry, names)].filter(([k]) => k !== tr('Linked Assets')).map(([k, v]) =>
            <div key={k} className="min-w-0 wrap-anywhere"><dt className="text-xs text-ink-muted">{k}</dt><dd className="mt-1">{v || '—'}</dd></div>)}</dl>
          <div className="flex flex-wrap gap-2">{linked.map(a => <LinkedAsset key={a.id} asset={a} newTab={false} />)}</div>
          <Discussion resource="inventory" recordId={entry.id}/>
          <button className={button} disabled={busy} aria-expanded={!!history} onClick={() => history ? setHistory(undefined) : void loadHistory()}><History size={15} />{tr('History')} · {entry.version}</button>
          {history?.map((row, i) => {
            const previous = history[i + 1]
            const before = previous ? values(previous, names) : new Map<string, string>()
            const after = values(row, names)
            const changes = [...new Set([...before.keys(), ...after.keys()])].filter(k => before.get(k) !== after.get(k))
            return <div className="space-y-2 rounded-xl border border-edge-default p-3 text-xs" key={i}>
              <p className="text-ink-muted">v{entry.version - i} · {new Date(row.at).toLocaleString(locale())} · {row.actor}</p>
              {changes.map(k => <div key={k} className="grid gap-1 wrap-anywhere sm:grid-cols-[1fr_2fr]"><span className="text-ink-secondary">{k}</span>
                <span>{previous && (before.get(k) || '—') + ' → '}{after.get(k) || '—'}</span></div>)}
            </div>
          })}
          {history && history.length < entry.version && <button className={button} disabled={busy} onClick={() => void loadHistory()}>{tr('Load more')}</button>}
        </div>}
      </div>
      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-edge-default p-4">
        {error && <p role="alert" className="w-full text-sm text-red-400">{error}</p>}
        {editing ? <>
          <button className={button} onClick={cancel} disabled={busy}>{tr('Cancel')}</button>
          <button className={primary} type="submit" form="ledger-form" disabled={!writable || busy}>{tr('Save')}</button>
        </> : entry && writable ? <>
          {!entry.assetIds.length && <button className={button + ' mr-auto text-red-400'} disabled={busy} onClick={() => {
            if (window.confirm(tr('Delete this inventory entry and its history?'))) void run(async () => { await inventoryApi.delete(entry); await reloadInventory(); close() })
          }}>{tr('Delete')}</button>}
          <button className={primary} disabled={busy} type="button" onClick={event => { event.preventDefault(); setDraft(entry); setAssetIds(entry.assetIds); setEditing(true) }}>{tr('Edit')}</button>
        </> : <button className={button} onClick={cancel}>{tr('Close')}</button>}
      </footer>
    </div>
  </div>
}

export default function InventoryLedger() {
  useLocale()
  const { inventory, assets, canWrite, isLoading, failedResources, currentOrg } = useApp()
  const { selectedId, openRecord, closeRecord } = useWorkspaceRecord()
  const [creating, setCreating] = useState(false)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [unlinked, setUnlinked] = useState(false)
  const names = new Map(assets.map(a => [a.id, a.name]))
  const term = query.trim().toLowerCase()
  const rows = inventory.filter(e => (!unlinked || !e.assetIds.length) &&
    [e.name, e.number, ...e.fields.flatMap(f => [f.label, f.value]), ...e.assetIds.map(id => names.get(id))]
      .some(x => x?.toLowerCase().includes(term)))
    .sort((a, b) => (a.sortIndex ?? Infinity) - (b.sortIndex ?? Infinity) || a.number.localeCompare(b.number, locale(), { numeric: true }))
  const selected = inventory.find(e => e.id === selectedId)
  const pages = Math.max(1, Math.ceil(rows.length / 20))
  const current = Math.min(page, pages)
  const create = canWrite('inventory')
  if (isLoading) return <p role="status">{tr('Loading…')}</p>
  if (failedResources.includes('inventory')) return <p role="alert">{tr('Failed to load organization data')}</p>
  return <section className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="workspace-title text-ink-primary">{tr('Inventory ledger')}</h1>
        <p className="mt-1 text-xs text-ink-muted">{tr('Entries')} · {rows.length} · {tr('Quantity')} · {rows.reduce((n, e) => n + e.quantity, 0)}</p></div>
      {create && <button className={primary} onClick={() => setCreating(true)}><Plus size={16} />{tr('New inventory entry')}</button>}
    </header>
    <div className="flex flex-wrap items-center gap-3">
      <label className="relative min-w-0 flex-1"><Search className="absolute left-3 top-4 text-ink-muted" size={16} />
        <input type="search" className={input + ' pl-9'} aria-label={tr('Search inventory')} placeholder={tr('Search inventory')} value={query} onChange={e => { setQuery(e.target.value); setPage(1) }} /></label>
      <label className="flex items-center gap-2 text-xs text-ink-secondary"><input type="checkbox" checked={unlinked} onChange={e => { setUnlinked(e.target.checked); setPage(1) }} />{tr('Without linked devices')}</label>
    </div>
    {!rows.length ? <div className="rounded-xl border border-dashed border-edge-default p-12 text-center text-sm text-ink-muted"><BookOpenText className="mx-auto mb-2" />{tr('No records found.')}</div> :
      <div className="overflow-hidden rounded-xl border border-edge-default bg-navy-800">
        <div className="hidden grid-cols-[1fr_2fr_1fr_1fr_0.6fr_1fr] gap-3 bg-navy-700 p-4 text-xs text-ink-secondary lg:grid">
          {['Inventory number', 'Equipment name', 'Received on', 'Unit value', 'Quantity', 'Total value'].map(key => <span key={key}>{tr(key)}</span>)}
        </div>
        <ul className="divide-y divide-edge-default">{rows.slice((current - 1) * 20, current * 20).map(e => <li key={e.id}>
          <button className="grid w-full grid-cols-2 items-center gap-3 p-4 text-left text-sm text-ink-primary tabular-nums hover:bg-navy-700 lg:grid-cols-[1fr_2fr_1fr_1fr_0.6fr_1fr]" onClick={() => openRecord(e.id)}>
            <span className="font-mono text-ink-link wrap-anywhere"><CommentCount resource="inventory" recordId={e.id} /><RecordIndex index={e.sortIndex} />{e.number}</span>
            <span className="min-w-0 font-medium wrap-anywhere">{e.name}<span className="block truncate text-xs text-ink-muted">{e.assetIds.map(id => names.get(id)).filter(Boolean).join(', ')}</span></span>
            {[['Received on', date(e.receivedOn)], ['Unit value', money(e.unitValue)], ['Quantity', String(e.quantity)], ['Total value', money(total(e))]].map(([k, v]) =>
              <span className="min-w-0 wrap-anywhere" key={k}><span className="block text-xs text-ink-muted lg:hidden">{tr(k!)}</span>{v}</span>)}
          </button>
        </li>)}</ul>
      </div>}
    {pages > 1 && <div className="flex items-center justify-between"><button className={button} disabled={current === 1} onClick={() => setPage(current - 1)}>{tr('Previous')}</button>
      <span>{current} / {pages}</span><button className={button} disabled={current === pages} onClick={() => setPage(current + 1)}>{tr('Next')}</button></div>}
    {selectedId && !selected && <p role="status">{tr('No records found.')}</p>}
    {creating && create ? <LedgerDialog key={'new-' + currentOrg?.id} close={() => setCreating(false)} saved={id => { setCreating(false); openRecord(id) }} /> :
      selected && <LedgerDialog key={selected.id} entry={selected} close={closeRecord} saved={() => {}} />}
  </section>
}
