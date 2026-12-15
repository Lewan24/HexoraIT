import { useRef, useState } from 'react'
import { ClipboardCheck, ScanLine, X } from 'lucide-react'
import { useApp } from '../context/useApp'
import { http, qs } from '../api/http'
import type { Asset } from '../api/types'
import { tr, locale } from '../i18n'
import { csv, download, result, scannedId, type CountHeader, type CountSheet } from '../lib/stocktake'
import { useLocations } from '../lib/useLocations'
import CameraScan from './CameraScan'

const btn = 'inline-flex items-center justify-center gap-2 rounded-lg border border-edge-default bg-navy-800 p-2 text-xs text-ink-secondary hover:bg-navy-700 disabled:opacity-50'
const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-500 px-3 py-2 text-xs font-medium text-white hover:bg-blue-400 disabled:opacity-50'
const field = 'w-full min-w-0 rounded-lg border border-edge-default bg-navy-800 p-2.5 text-sm text-ink-primary'
const date = (v: string) => new Date(v).toLocaleString(locale())

export default function StocktakeDialog({ org, scope, selected }: { org: string; scope: Asset[]; selected: boolean }) {
  const { assets, inventory, canWrite, moveAssets } = useApp()
  const modal = useRef<HTMLDialogElement>(null)
  const [sheet, setSheet] = useState<CountSheet>()
  const [reports, setReports] = useState<CountHeader[]>([])
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState(false)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [notice, setNotice] = useState('')
  const [found, setFound] = useState('')
  const { places = [], refresh } = useLocations(org)
  const [review, setReview] = useState(false)
  const [limit, setLimit] = useState(50)
  const physical = scope.filter(a => a.type !== 'VirtualMachine')
  const numbers = new Map(inventory.flatMap(e => e.assetIds.map(id => [id, e.number] as const)))
  const devices = new Map(assets.filter(a => a.type !== 'VirtualMachine').map(a => [a.id, a]))
  const rows = new Map(sheet?.rows.map(r => [r.assetId, r]))
  const seen = sheet?.rows.filter(r => r.expected && r.seenAt).length ?? 0
  const expected = sheet?.rows.filter(r => r.expected).length ?? 0
  const extra = sheet?.rows.filter(r => !r.expected).length ?? 0
  const different = sheet?.rows.filter(r => result(r) === 'Different location').length ?? 0
  const endpoint = (id?: string) => '/stocktakes' + (id ? '/' + id : '') + qs({ organizationId: org })
  const locked = useRef(false)
  async function run(fn: () => Promise<void>) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setNotice('')
    try { await fn() } catch {
      setNotice(tr('Could not update stocktake. Reopen it to refresh.'))
    } finally { locked.current = false; setBusy(false) }
  }
  async function load(id?: string) {
    setCamera(false)
    setReview(false)
    setQuery('')
    setStatus('')
    setFound('')
    setLimit(50)
    const list = await http.get<CountHeader[]>(endpoint())
    setReports(list.filter(s => s.closedAt))
    const target = id ?? list.find(s => !s.closedAt)?.id
    setSheet(target ? await http.get<CountSheet>(endpoint(target)) : undefined)
  }
  function open() {
    setSheet(undefined)
    setReports([])
    refresh()
    modal.current?.showModal()
    void run(() => load())
  }
  function change(action: 'scan' | 'undo' | 'close', assetId?: string) {
    if (!sheet) return
    setCamera(false)
    if (action === 'scan' && (!assetId || !devices.has(assetId))) { setNotice(tr('Unknown or inaccessible device.')); return }
    if (assetId && action === 'scan' && rows.get(assetId)?.seenAt) { setNotice(tr('Already counted')); return }
    void run(async () => {
      const updated = await http.patch<CountSheet>(endpoint(sheet.id), {
        action, version: sheet.version, assetId, foundId: found || null,
      })
      setSheet(updated)
      setQuery('')
      setStatus('')
      if (assetId) setNotice(tr(action === 'undo' ? 'Undone' : 'Counted') + ' · ' + devices.get(assetId)?.name)
    })
  }
  function exportReport(report: CountSheet) {
    const data = csv([
      ['ID', tr('Name'), tr('Location'), tr('Found at'), tr('Result'), tr('Scanned at'), tr('Started'), tr('Closed')],
      ...report.rows.map(r => [r.assetId, r.name, r.location, r.found ?? '', tr(result(r)), r.seenAt ?? '', report.startedAt, report.closedAt ?? '']),
    ])
    download(new Blob([data], { type: 'text/csv;charset=utf-8' }), 'HexoraIT-' + report.id + '.csv')
  }
  const active = sheet && !sheet.closedAt && !review
  const search = query.trim().toLowerCase()
  const ids = active && search ? [...devices.keys()] : [...rows.keys()]
  const matches = ids.filter(id => {
    const r = rows.get(id)
    if (status && (!r || result(r) !== status)) return false
    return !search || [r?.name, devices.get(id)?.name, numbers.get(id), id, devices.get(id)?.serial]
      .some(v => v?.toLowerCase().includes(search))
  })
  return <>
    <button className={btn} onClick={open}><ClipboardCheck size={16} />{tr('Stocktake')}</button>
    <dialog ref={modal} aria-labelledby="stock-title" onClose={() => setCamera(false)} onCancel={e => { if (busy) e.preventDefault() }}
      className="m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-2xl border border-edge-default bg-navy-800 text-sm text-ink-primary shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm">
      <header className="flex items-center justify-between border-b border-edge-default px-5 py-3">
        <h2 id="stock-title" className="flex items-center gap-2 font-semibold"><ClipboardCheck size={18} className="text-ink-link"/>{tr('Stocktake')}</h2>
        <button className={btn} disabled={busy} aria-label={tr('Close')} onClick={() => modal.current?.close()}><X size={16}/></button>
      </header>
      <fieldset disabled={busy} className="min-w-0 space-y-4 p-4 sm:p-5">
        {busy && <p role="status">{tr('Loading…')}</p>}
        {notice && <p role="status" className="wrap-anywhere text-ink-link">{notice}</p>}
        {!sheet && !busy && <>
          <div>
            <p className="font-medium">{tr(selected ? 'Selected devices' : 'Current filter')} · {physical.length}</p>
            <p className="mt-1 text-xs text-ink-muted">{tr('Virtual machines are excluded. Your progress is saved after every scan.')}</p>
          </div>
          <ul className="max-h-48 divide-y divide-edge-default overflow-auto text-xs">
            {physical.slice(0, 50).map(a => <li className="flex justify-between gap-3 py-2 wrap-anywhere" key={a.id}>
              <span>{a.name}</span><span className="text-ink-muted">{a.location || '—'}</span>
            </li>)}
            {physical.length > 50 && <li>+ {physical.length - 50}</li>}
          </ul>
          {physical.length > 2000 && <p>{tr('Narrow your selection to 2000 devices.')}</p>}
          <button className={primary} disabled={!physical.length || physical.length > 2000}
            onClick={() => run(async () => {
              setSheet(await http.post<CountSheet>(endpoint(), { assetIds: physical.map(a => a.id) }))
            })}>{tr('Start stocktake')}</button>
        </>}
        {sheet && <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-muted">{tr(sheet.closedAt ? 'Closed' : 'Started')} · {date(sheet.closedAt ?? sheet.startedAt)}</p>
            {sheet.closedAt ? <div className="flex gap-2">
              <button className={btn} onClick={() => run(() => load())}>{tr('Back')}</button>
              <button className={primary} onClick={() => exportReport(sheet)}>{tr('Download CSV')}</button>
            </div> : <button className={btn} onClick={() => { setCamera(false); setReview(!review); setQuery(''); setStatus('') }}>
              {tr(review ? 'Resume counting' : 'Review results')}</button>}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([['Confirmed', seen - different], ['Missing', expected - seen], ['Different location', different], ['Extra', extra]] as const).map(([key, n]) =>
              <button key={key} aria-pressed={status === key} className={btn + ' flex-col aria-pressed:border-blue-500'} onClick={() => setStatus(status === key ? '' : key)}>
                <strong className="text-lg tabular-nums text-ink-primary">{n}</strong>{tr(key)}
              </button>)}
          </div>
          {active && <>
            <label className="block text-xs text-ink-secondary">{tr('Found at')}
              <select className={field + ' mt-1'} disabled={camera} value={found} onChange={e => setFound(e.target.value)}>
                <option value="">{tr('Check presence only')}</option>
                {places.map(p => <option key={p.id} value={p.id}>{p.path}</option>)}
              </select>
            </label>
            <button className={primary + ' w-full'} onClick={() => { setNotice(''); setCamera(!camera) }}>
              <ScanLine size={17} />{tr(camera ? 'Stop camera' : 'Scan QR code')}
            </button>
            {camera && <CameraScan onCode={text => change('scan', scannedId(text, location.href, org) ?? undefined)} />}
          </>}
          {!active && !sheet.closedAt && <div className="space-y-2">
            <p className="text-xs text-ink-secondary">{tr('Closing freezes the report. Asset locations will not change automatically.')}</p>
            <button className={primary} onClick={() => change('close')}>{tr('Close stocktake')}</button>
          </div>}
          <input type="search" className={field} aria-label={tr('Search devices')} placeholder={tr('Search by name, number, serial or ID')}
            value={query} onChange={e => { setQuery(e.target.value); setLimit(50) }} />
          <ul className="max-h-[36dvh] divide-y divide-edge-default overflow-y-auto">
            {matches.slice(0, limit).map(id => {
              const r = rows.get(id)
              const a = devices.get(id)
              const destination = places.find(p => p.id === r?.foundId)
              return <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0 flex-1 basis-40 wrap-anywhere">
                  <p className="font-medium">{r?.name ?? a?.name}</p>
                  <p className="text-xs text-ink-muted">{numbers.get(id)} · #{id.slice(0, 8)} · {(r?.location ?? a?.location) || '—'}{r?.found && ' → ' + r.found}</p>
                  {r && <p className="mt-1 text-xs text-ink-link">{tr(result(r))}</p>}
                </div>
                {active && <button className={btn} onClick={() => change(r?.seenAt ? 'undo' : 'scan', id)}>
                  {tr(r?.seenAt ? 'Undo' : r ? 'Confirm' : 'Add as extra')}
                </button>}
                {sheet.closedAt && a && destination && a.locationId !== destination.id && canWrite('assets', id) &&
                  <button className={btn} onClick={() => {
                    if (window.confirm(tr('Confirm move') + '\n' + a.name + '\n' + (a.location || '—') + ' → ' + destination.path))
                      void run(() => moveAssets([id], destination.id))
                  }}>{tr('Correct location')}</button>}
              </li>
            })}
            {!matches.length && <li className="text-xs text-ink-muted">{tr('No records found.')}</li>}
            {matches.length > limit && <li><button className={btn} onClick={() => setLimit(limit + 50)}>{tr('Show more')}</button></li>}
          </ul>
        </>}
        {!!reports.length && !sheet?.closedAt && <details>
          <summary className="cursor-pointer text-xs text-ink-link">{tr('Closed reports')} ({reports.length})</summary>
          {reports.map(r => <button key={r.id} className={btn + ' mt-2 w-full'} onClick={() => run(() => load(r.id))}>{date(r.startedAt)}</button>)}
        </details>}
      </fieldset>
    </dialog>
  </>
}
