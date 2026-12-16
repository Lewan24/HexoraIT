import { useEffect, useRef, useState } from 'react'
import { CircleCheck, PauseCircle, ArrowLeft, ChevronRight, ClipboardCheck, History, Keyboard, ListChecks, MapPin, ScanLine, X } from 'lucide-react'
import { useApp } from '../context/useApp'
import { http, qs } from '../api/http'
import { tr, locale } from '../i18n'
import { csv, totals, download, result, scannedId, type CountHeader, type CountSheet } from '../lib/stocktake'
import { useLocations } from '../lib/useLocations'
import CameraScan from './CameraScan'

const btn = 'motion-safe:transition-all motion-safe:active:scale-95 inline-flex items-center justify-center gap-2 rounded-lg border border-edge-default bg-navy-800 p-2 text-xs text-ink-secondary hover:bg-navy-700 disabled:opacity-50'
const primary = 'motion-safe:transition-all motion-safe:active:scale-95 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-500 px-3 py-2 text-xs font-medium text-white hover:bg-blue-400 disabled:opacity-50'
const field = 'w-full min-w-0 rounded-lg border border-edge-default bg-navy-800 p-2.5 text-sm text-ink-primary'
const date = (v: string) => new Date(v).toLocaleString(locale())

function locationNames(sheet: CountSheet) {
  return [...new Set(sheet.rows.filter(row => row.expected).map(row => row.location || tr('No location')))]
}

const methods = [
  { icon: ScanLine, name: 'Scan QR code', hint: 'Use the camera on your device' },
  { icon: Keyboard, name: 'USB scanner', hint: 'Scan into the search field' },
  { icon: ListChecks, name: 'Manual check', hint: 'Confirm devices from the list' },
] as const

function ReportCard({ report, url, onOpen }: { report: CountHeader; url: string; onOpen: () => void }) {
  const [data, setData] = useState<{ counts: ReturnType<typeof totals>; locations: string; early: boolean } | null>()
  useEffect(() => {
    let current = true
    http.get<CountSheet>(url).then(value => { if (current) setData({ counts: totals(value), early: value.closedEarly ?? value.rows.some(r => r.expected && !r.seenAt), locations: locationNames(value).join(' · ') }) })
      .catch(() => { if (current) setData(null) })
    return () => { current = false }
  }, [url])
  const counts = data?.counts ?? totals()
  const issues = counts.Missing + counts.Extra + counts['Different location']
  const ratio = counts.Confirmed / Math.max(1, counts.Confirmed + issues)
  return <button onClick={onOpen} className="group motion-safe:animate-[fadeSlideIn_220ms_ease-out] flex min-w-0 flex-col gap-4 rounded-2xl border border-edge-default bg-navy-800 p-5 text-left hover:border-blue-500 motion-safe:transition-all motion-safe:hover:-translate-y-1">
    <span className="flex w-full items-center justify-between gap-2 text-xs text-ink-secondary">
      {date(report.startedAt)} · #{report.id.slice(0, 8)}
      <ChevronRight size={17} className="text-ink-link motion-safe:transition-transform motion-safe:group-hover:translate-x-1"/>
    </span>
    {data ? <>
      <span className="flex items-start gap-2 font-semibold wrap-anywhere"><MapPin size={17} className="shrink-0 text-ink-link"/>
        <span className="line-clamp-3">{data.locations || '—'}</span>
      </span>
      <span className="mt-auto flex w-full flex-wrap justify-between gap-2 text-xs tabular-nums">
        <span className="text-green-400">{tr('Confirmed')} · {counts.Confirmed}</span>
        <span className={issues ? 'text-amber-400' : 'text-ink-muted'}>{tr('Discrepancies')} · {issues}</span>
      </span>
      <span className="h-1.5 w-full overflow-hidden rounded-full bg-navy-700">
        <span className="block h-full bg-green-500" style={{width: ratio * 100 + '%'}}/>
      </span>
      {data.early && <span className="rounded-lg bg-amber-500/10 px-2 py-1 text-xs text-amber-400">{tr('Closed manually before completion')}</span>}
      <span className="text-xs text-ink-muted">{tr('Closed')} · {date(report.closedAt!)}</span>
    </> : tr(data === null ? 'Could not update stocktake. Reopen it to refresh.' : 'Loading…')}
  </button>
}

export default function StocktakePage({ onBack }: { onBack: () => void }) {
  const { currentOrg, canWrite } = useApp()
  if (!currentOrg || !canWrite('assets')) return <p>{tr('Access forbidden')}</p>
  return <Stocktake key={currentOrg.id} org={currentOrg.id} onBack={onBack}/>
}

function Stocktake({ org, onBack }: { org: string; onBack: () => void }) {
  const { assets, inventory, canWrite, moveAssets } = useApp()
  const modal = useRef<HTMLDialogElement>(null)
  const [sheet, setSheet] = useState<CountSheet>()
  const searchField = useRef<HTMLInputElement>(null)
  const [source] = useState(() => {
    try {
      const value = JSON.parse(sessionStorage.getItem('stocktake:' + org) ?? '{}')
      return { ids: new Set<string>(value.ids), selected: !!value.selected, location: String(value.location || '') }
    } catch { return { ids: new Set<string>(), selected: false, location: '' } }
  })
  const [choice, setChoice] = useState(source.ids.size ? '*' : source.location)
  const [method, setMethod] = useState(2)
  const [branch, setBranch] = useState('')
  const [reportLimit, setReportLimit] = useState(6)
  const [ready, setReady] = useState(false)
  const [history, setHistory] = useState(false)
  const [baseline, setBaseline] = useState<CountSheet>()
  const [offline, setOffline] = useState(false)
  const [reports, setReports] = useState<CountHeader[]>([])
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState(false)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [notice, setNotice] = useState('')
  const [found, setFound] = useState('')
  const { places = [], failed } = useLocations(org)
  const finish = useRef<HTMLDialogElement>(null)
  const [limit, setLimit] = useState(50)
  const locationChoice = places.find(p => p.id === choice)
  const physical = assets.filter(a => a.type !== 'VirtualMachine' && (
    !choice || (choice === '*' ? source.ids.has(a.id) : choice === '-' ? !a.locationId :
      locationChoice && a.locationId && (a.locationId === choice || a.location.startsWith(locationChoice.path + ' › ')))))
  const scopeName = choice === '*' ? tr(source.selected ? 'Selected devices' : 'Current filter') :
    choice === '-' ? tr('Without a location link') : locationChoice?.path ?? tr('All locations')
  const numbers = new Map(inventory.flatMap(e => e.assetIds.map(id => [id, e.number] as const)))
  const devices = new Map(assets.filter(a => a.type !== 'VirtualMachine').map(a => [a.id, a]))
  const rows = new Map(sheet?.rows.map(r => [r.assetId, r]))
  const counts = totals(sheet)
  const prior = totals(baseline)
  const previous = new Map(baseline?.rows.map(r => [r.assetId, r]))
  const seen = counts.Confirmed + counts['Different location']
  const expected = seen + counts.Missing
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
  const liveId = !history && sheet && !sheet.closedAt ? sheet.id : undefined
  useEffect(() => {
    if (!liveId) return
    let cancelled = false
    let pending = false
    async function sync() {
      if (pending || locked.current || document.hidden) return
      pending = true
      try {
        const latest = await http.get<CountSheet>('/stocktakes/' + liveId + qs({ organizationId: org }))
        if (cancelled || locked.current) return
        setOffline(false)
        setSheet(current => current?.id === latest.id && latest.version > current.version ? latest : current)
        if (latest.closedAt) {
          setCamera(false)
          setHistory(true)
          setReports(current => [latest, ...current.filter(r => r.id !== latest.id)])
        }
      } catch {
        if (!cancelled) setOffline(true)
      } finally { pending = false }
    }
    const timer = window.setInterval(sync, 8000)
    document.addEventListener('visibilitychange', sync)
    return () => {
      cancelled = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [liveId, org])
  async function load(archive = false, id?: string) {
    setBranch('')
    setBaseline(undefined)
    setOffline(false)
    setCamera(false)
    setQuery('')
    setStatus('')
    setFound('')
    setMethod(2)
    setLimit(50)
    const list = await http.get<CountHeader[]>(endpoint())
    setReports(list.filter(s => s.closedAt).sort((a,b) => b.closedAt!.localeCompare(a.closedAt!)))
    const target = id ?? list.find(s => !s.closedAt)?.id
    const next = target && (!archive || id) ? await http.get<CountSheet>(endpoint(target)) : undefined
    setSheet(next)
    setHistory(archive)
    setReady(true)
  }
  useEffect(() => { void run(() => load()) }, [])
  function change(action: 'scan' | 'undo' | 'close', assetId?: string) {
    if (!sheet) return
    setCamera(false)
    if (action === 'scan' && (!assetId || !devices.has(assetId))) { setNotice(tr('Unknown or inaccessible device.')); return }
    if (assetId && action === 'scan' && rows.get(assetId)?.seenAt) { setNotice(tr('Already counted')); return }
    void run(async () => {
      const updated = await http.patch<CountSheet>(endpoint(sheet.id), {
        action, version: sheet.version, assetId, foundId: found || null,
      })
      setOffline(false)
      setBranch('')
      setSheet(updated)
      if (updated.closedAt) {
        finish.current?.close()
        setHistory(true)
        setReports(current => [updated, ...current.filter(r => r.id !== updated.id)])
      }
      setQuery('')
      setStatus('')
      if (action === 'close') onBack()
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
  const active = sheet && !sheet.closedAt
  const completed = !!active && expected > 0 && !counts.Missing
  useEffect(() => {
    if (completed) {
      setCamera(false)
      finish.current?.showModal()
    }
  }, [completed, sheet?.id])
  const search = query.trim().toLowerCase()
  const ids = active && search ? [...devices.keys()] : [...new Set([...rows.keys(), ...previous.keys()])]
  const matches = ids.filter(id => {
    const r = rows.get(id)
    if (branch && ((r ?? previous.get(id))?.location || tr('No location')) !== branch) return false
    if (status && (!r || result(r) !== status)) return false
    return !search || [previous.get(id)?.name, r?.name, devices.get(id)?.name, numbers.get(id), id, devices.get(id)?.serial]
      .some(v => v?.toLowerCase().includes(search))
  })

  const methodPicker = <div className="grid gap-3 sm:grid-cols-3">
    {methods.map(({icon: Icon, name, hint}, i) => <button key={name} aria-pressed={method === i}
      onClick={() => {
        setMethod(i)
        setCamera(!!active && i === 0)
        if (active && i !== 0) searchField.current?.focus()
      }}
      className="flex items-center gap-3 rounded-xl border border-edge-default bg-navy-800 p-4 text-left hover:border-blue-400 aria-pressed:border-blue-500 aria-pressed:bg-blue-500/10 motion-safe:transition-all motion-safe:hover:-translate-y-0.5">
      <Icon size={22} className="shrink-0 text-ink-link"/>
      <span><strong className="block font-medium">{tr(name)}</strong><span className="text-xs text-ink-muted">{tr(hint)}</span></span>
    </button>)}
  </div>
  const picker = <label className="block min-w-0 text-xs text-ink-secondary">{tr('Location')}
    <select className={field + ' mt-2'} value={choice} onChange={e => setChoice(e.target.value)}>
      <option value="">{tr('All locations')}</option>
      {!!source.ids.size && <option value="*">{tr(source.selected ? 'Selected devices' : 'Current filter')}</option>}
      <option value="-">{tr('Without a location link')}</option>
      {places.map(p => <option key={p.id} value={p.id}>{p.path}</option>)}
    </select>
  </label>
  return <section aria-labelledby="stock-title" className="mx-auto max-w-6xl space-y-5 text-sm text-ink-primary">
    <button className={btn} onClick={onBack}><ArrowLeft size={16}/>{tr('Assets')}</button>
    <h1 id="stock-title" className="workspace-title flex items-center gap-3"><ClipboardCheck className="text-ink-link"/>{tr('Stocktake')}</h1>
    <fieldset disabled={busy} className="min-w-0 space-y-5">
      <div className="flex border-b border-edge-default">
        {[false, true].map(archive => <button key={String(archive)} aria-pressed={history === archive}
          className="flex flex-1 items-center justify-center gap-2 border-b-2 border-transparent px-2 py-3 font-medium text-ink-muted hover:text-ink-primary aria-pressed:border-blue-500 aria-pressed:text-ink-link motion-safe:transition-colors sm:flex-none sm:px-5"
          onClick={() => run(() => load(archive))}>
          {archive ? <History size={17}/> : <ClipboardCheck size={17}/>}
          {tr(archive ? 'History' : 'Current count')}
          {archive && <span className="rounded-full bg-navy-700 px-2 text-xs">{reports.length}</span>}
        </button>)}
      </div>
      {offline && <p role="alert" className="text-amber-400">{tr('Live updates interrupted. Retrying…')}</p>}
      {busy && <p role="status" className="text-ink-muted">{tr('Loading…')}</p>}
      {notice && <p role="status" className="wrap-anywhere text-ink-link">{notice}</p>}
      {history && !sheet && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {reports.slice(0, reportLimit).map(r => <ReportCard key={r.id} report={r} url={endpoint(r.id)} onOpen={() => run(() => load(true, r.id))}/>)}
        {!reports.length && <p>{tr('No records found.')}</p>}
        {reports.length > reportLimit && <button className={btn + ' col-span-full'} onClick={() => setReportLimit(reportLimit + 6)}>{tr('Show more')}</button>}
      </div>}
      {!history && !sheet && ready && <>
        <h2 className="font-semibold">{tr('Counting method')}</h2>
        {methodPicker}
        <div className="motion-safe:animate-[fadeSlideIn_220ms_ease-out] space-y-5 rounded-2xl border border-edge-default bg-navy-800 p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1 basis-52">
              <p className="flex items-center gap-2 text-xs text-ink-muted"><MapPin size={15}/>{tr('Location')}</p>
              <h2 className="mt-2 text-lg font-semibold wrap-anywhere">{scopeName} · {physical.length}</h2>
            </div>
            <button className={primary + ' min-h-11'} onClick={() => modal.current?.showModal()}>
              <ClipboardCheck size={17}/>{tr('Start stocktake')}
            </button>
          </div>
          <p className="text-xs text-ink-secondary">{tr('Virtual machines are excluded. Your progress is saved after every scan.')}</p>
          <ul className="max-h-64 divide-y divide-edge-default overflow-auto text-xs">
            {physical.slice(0, 50).map(a => <li className="flex justify-between gap-3 py-3 wrap-anywhere" key={a.id}>
              <span>{a.name}</span><span className="text-ink-muted">{a.location || '—'}</span>
            </li>)}
            {physical.length > 50 && <li>+ {physical.length - 50}</li>}
          </ul>
        </div>
        <dialog ref={modal} aria-labelledby="stock-scope" onCancel={e => { if (busy) e.preventDefault() }}
          className="motion-safe:animate-[modalIn_180ms_ease-out] m-auto w-[calc(100%-2rem)] max-w-lg space-y-5 rounded-2xl border border-edge-default bg-navy-800 p-5 text-ink-primary shadow-xl backdrop:bg-black/60 backdrop:backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <h2 id="stock-scope" className="font-semibold">{tr('Choose scope')}</h2>
            <button className={btn} aria-label={tr('Close')} onClick={() => modal.current?.close()}><X size={16}/></button>
          </div>
          {picker}
          {failed && <p role="alert">{tr('Location operation failed')}</p>}
          <p className="text-xs text-ink-secondary">{tr('Includes child locations')} · {physical.length}</p>
          {notice && <p role="alert">{notice}</p>}
          {physical.length > 2000 && <p>{tr('Narrow your selection to 2000 devices.')}</p>}
          <button className={primary + ' w-full min-h-11'} disabled={!physical.length || physical.length > 2000}
            onClick={() => run(async () => {
              const created = await http.post<CountSheet>(endpoint(), { assetIds: physical.map(a => a.id) })
              modal.current?.close()
              setSheet(created)
              setFound('')
              setCamera(method === 0)
              if (method === 1) requestAnimationFrame(() => searchField.current?.focus())
            })}>{tr('Start stocktake')} · {physical.length}</button>
        </dialog>
      </>}
        {sheet && <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-muted">{tr(sheet.closedAt ? 'Closed' : 'Started')} · {date(sheet.closedAt ?? sheet.startedAt)}</p>
            {sheet.closedAt ? <div className="flex gap-2">
              <button className={btn} onClick={() => run(() => load(true))}>{tr('Back')}</button>
              <button className={primary} onClick={() => exportReport(sheet)}>{tr('Download CSV')}</button>
            </div> : <div className="flex flex-wrap gap-2">
              <button className={btn + ' min-h-11 border-amber-500/60 bg-amber-500/15 px-4 font-semibold text-amber-400 hover:bg-amber-500/25'} onClick={onBack}>
                <PauseCircle size={18}/>{tr('Pause and exit')}
              </button>
              <button className={primary + ' min-h-11'} onClick={() => { setCamera(false); finish.current?.showModal() }}>
                <CircleCheck size={18}/>{tr('Close stocktake')}
              </button>
            </div>}
          </div>
          {sheet.closedAt && (sheet.closedEarly ?? counts.Missing > 0) && <p className="text-amber-400">{tr('Closed manually before completion')}</p>}
          {active && <dialog ref={finish} aria-labelledby="stock-finish" onCancel={e => { if (busy) e.preventDefault() }}
            className="motion-safe:animate-[modalIn_180ms_ease-out] m-auto w-[calc(100%-2rem)] max-w-lg space-y-5 rounded-2xl border border-edge-default bg-navy-800 p-5 text-ink-primary shadow-xl backdrop:bg-black/60 backdrop:backdrop-blur-sm">
            <h2 id="stock-finish" className="text-lg font-semibold">{tr(completed ? 'All devices counted' : 'Finish early?')}</h2>
            <p className="text-sm text-ink-secondary">{tr(completed ? 'Confirm to save the final report.' : 'Unconfirmed devices will be marked missing. The report will show a manual finish.')}</p>
            <dl className="grid grid-cols-2 gap-3">
              {(Object.keys(counts) as (keyof typeof counts)[]).map(key => <div key={key} className="rounded-xl bg-navy-900/60 p-3">
                <dt className="text-xs text-ink-secondary">{tr(key)}</dt>
                <dd className="text-xl font-semibold tabular-nums">{counts[key]}</dd>
              </div>)}
            </dl>
            <p className="text-xs text-ink-secondary">{tr('Closing freezes the report. Asset locations will not change automatically.')}</p>
            {notice && <p role="status">{notice}</p>}
            <div className="flex flex-wrap gap-2">
              <button className={btn + ' min-h-11 flex-1'} onClick={() => finish.current?.close()}>{tr('Return to count')}</button>
              <button className={primary + ' min-h-11 flex-1'} onClick={() => change('close')}>{tr('Finish and exit')}</button>
            </div>
          </dialog>}
          {!sheet.closedAt && <div className="space-y-2 rounded-xl border border-edge-default bg-navy-900/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="tabular-nums">{seen} / {expected} · {Math.round(100 * seen / Math.max(1, expected))}%</strong>
            </div>
            <progress aria-label={tr('Current count')} className="block h-2 w-full accent-blue-500" max={expected || 1} value={seen}/>
            <p className="text-xs text-ink-secondary">{tr('Each confirmation is saved. Reopen to resume.')}</p>
          </div>}
          {history && sheet.closedAt && reports.length > 1 && <label className="block text-xs text-ink-secondary">
            {tr('Compare with')}
            <select className={field + ' mt-1'} value={baseline?.id ?? ''} onChange={e => {
              const id = e.target.value
              void run(async () => {
                setBaseline(id ? await http.get<CountSheet>(endpoint(id)) : undefined)
                setBranch('')
                setStatus('')
                setQuery('')
                setLimit(50)
              })
            }}>
              <option value="">{tr('No comparison')}</option>
              {reports.filter(r => r.id !== sheet.id).map(r => <option key={r.id} value={r.id}>{date(r.closedAt!)} · #{r.id.slice(0, 8)}</option>)}
            </select>
            {baseline && <span className="mt-2 block">{tr('Reference → selected report. Counts may cover different devices.')}</span>}
          </label>}
          <div className="motion-safe:animate-[fadeSlideIn_220ms_ease-out] grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(Object.keys(counts) as (keyof typeof counts)[]).map(key =>
              <button key={key} aria-pressed={status === key} className={btn + ' flex-col py-4 aria-pressed:border-blue-500 aria-pressed:bg-blue-500/10'} onClick={() => setStatus(status === key ? '' : key)}>
                <strong className={'text-2xl tabular-nums ' + (key === 'Confirmed' ? 'text-green-400' : counts[key] ? 'text-amber-400' : 'text-ink-primary')}>{baseline && <span className="text-ink-muted">{prior[key]} → </span>}{counts[key]}</strong>{tr(key)}
              </button>)}
          </div>
          <div className="flex max-h-32 flex-wrap items-center gap-2 overflow-auto">
            <span className="text-xs text-ink-muted">{tr('Locations')}</span>
            {[...new Set([...locationNames(sheet), ...(baseline ? locationNames(baseline) : [])])].map(name => <button key={name} aria-pressed={branch === name}
              className={btn + ' max-w-full wrap-anywhere aria-pressed:border-blue-500 aria-pressed:text-ink-link'}
              onClick={() => { setBranch(branch === name ? '' : name); setLimit(50) }}><MapPin size={14}/>{name}</button>)}
          </div>
          {active && methodPicker}
          {active && <div className="space-y-3 rounded-xl border border-edge-default p-3">
            <label className="block text-xs text-ink-secondary">{tr('Found at')}
              <select className={field + ' mt-1'} disabled={camera} value={found} onChange={e => setFound(e.target.value)}>
                <option value="">{tr('Check presence only')}</option>
                {places.map(p => <option key={p.id} value={p.id}>{p.path}</option>)}
              </select>
            </label>
            {method === 0 && <button className={primary + ' w-full'} onClick={() => { setNotice(''); setCamera(!camera) }}>
              <ScanLine size={17} />{tr(camera ? 'Stop camera' : 'Scan QR code')}
            </button>}
            {method === 1 && <p className="text-xs text-ink-muted">{tr('USB scanner: focus the search field, scan the label and press Enter.')}</p>}
            {camera && <CameraScan onCode={text => change('scan', scannedId(text, location.href, org) ?? undefined)} />}
          </div>}

          <input ref={searchField} type="search" className={field} aria-label={tr('Search devices')} placeholder={tr('Search by name, number, serial or ID')}
            onKeyDown={e => {
              if (active && e.key === 'Enter' && query.trim().startsWith('http')) {
                e.preventDefault()
                change('scan', scannedId(query.trim(), location.href, org) ?? undefined)
              }
            }}
            value={query} onChange={e => { setQuery(e.target.value); setLimit(50) }} />
          <ul className="divide-y divide-edge-default rounded-xl border border-edge-default bg-navy-800 px-4">
            {matches.slice(0, limit).map(id => {
              const r = rows.get(id)
              const before = previous.get(id)
              const a = devices.get(id)
              const destination = places.find(p => p.id === r?.foundId)
              return <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0 flex-1 basis-40 wrap-anywhere">
                  <p className="font-medium">{r?.name ?? before?.name ?? a?.name}</p>
                  <p className="text-xs text-ink-muted">{numbers.get(id)} · #{id.slice(0, 8)} · {(r?.location ?? before?.location ?? a?.location) || '—'}{r?.found && ' → ' + r.found}</p>
                  {(r || before) && <p className="mt-1 text-xs text-ink-link">
                    {baseline && <span className="text-ink-secondary">{before ? tr(result(before)) : tr('Outside scope')} → </span>}
                    {r ? tr(result(r)) : tr('Outside scope')}
                  </p>}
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
      </fieldset>
  </section>
}
