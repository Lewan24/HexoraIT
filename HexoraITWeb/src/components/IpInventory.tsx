import RetentionControl from './RetentionControl'
import { useEffect, useState } from 'react'
import { Ban, ChevronLeft, ChevronRight, Fingerprint, Globe, RefreshCw, Search, ShieldCheck, Unlock } from 'lucide-react'
import { ipApi, type IpAction, type IpPage, type IpStatus, type RequestPage } from '../api/audit'
import { locale, tr, useLocale } from '../i18n'
import AdminDialog from './AdminDialog'
import { config } from '../../config'

const labels = { ban: 'Block IP', unban: 'Unblock IP', trust: 'Trust IP', untrust: 'Remove trust', details: 'Request statistics' }
const field = 'rounded-xl border border-edge-default bg-navy-900 px-3 py-2.5 text-sm text-ink-primary min-w-0 focus:border-blue-400'
const time = (value?: string) => value ? new Date(value).toLocaleString(locale()) : '—'
type Selection = { action: IpAction | 'details'; row?: IpStatus }

function Pages({ page, more, move }: { page: number; more: boolean; move: (page: number) => void }) {
  if (!more && page === 1) return null
  return <div className="flex items-center justify-center gap-4 py-3 text-xs">
    <button className="audit-button" aria-label={tr('Previous')} disabled={page === 1} onClick={() => move(page - 1)}><ChevronLeft size={15}/></button>
    {page}
    <button className="audit-button" aria-label={tr('Next')} disabled={!more} onClick={() => move(page + 1)}><ChevronRight size={15}/></button>
  </div>
}

export function IpDialog({ selection: { action, row }, close, saved }: { selection: Selection; close: () => void; saved: () => void }) {
  const [ip, setIp] = useState(row?.ip ?? '')
  const [minutes, setMinutes] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<RequestPage>()
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (action !== 'details') return
    let active = true
    ipApi.requests(ip, page, !!row?.trusted).then(result => { if (active) setData(result) })
      .catch(() => { if (active) setError(tr('Unable to load audit logs')) })
    return () => { active = false }
  }, [ip, action, page, row?.trusted])
  const submit = async () => {
    if (action === 'details' || saving) return
    setSaving(true)
    try { await ipApi.change(ip.trim(), action, minutes ? Number(minutes) : undefined); saved() }
    catch (e) { setError(e instanceof Error ? tr(e.message) : tr('Refresh IP rules')); setSaving(false) }
  }
  return <AdminDialog title={tr(labels[action])} close={close} busy={saving} error={error}>
      {row && <div className="space-y-2"><strong className="font-mono break-all">{ip}</strong>
        {row.changedAt && !row.locked && <p className="text-xs text-ink-muted">{tr(row.automatic ? 'Automatic ban' : 'Rule updated')} · {time(row.changedAt)}</p>}</div>}
      {action === 'details' ? <>
        {!data && !error && <RefreshCw className="animate-spin" size={16}/>}
        {data?.items.length === 0 && <p>{tr('No requests')}</p>}
        {data?.items.map(r => <div key={r.method + ' ' + r.path} className="border-t border-edge-subtle pt-3">
          <div className="flex items-start gap-3 text-xs"><b className="text-blue-400">{r.method}</b><code className="flex-1 break-all">{r.path}</code><b>{r.count} ×</b></div>
          <div className="text-[11px] text-ink-muted mt-1">{time(r.last)}{r.blocked > 0 && <span className="ml-2 text-red-400">{tr('Blocked requests')} · {r.blocked}</span>}</div>
          <div className="mt-2 h-1 rounded bg-navy-700"><div className="bg-blue-400 h-full rounded" style={{ width: (100 * r.count / data.items[0]!.count) + '%' }}/></div>
        </div>)}
        <Pages page={page} more={!!data?.more} move={n => { setData(undefined); setError(''); setPage(n) }}/>
      </> : <form className="space-y-5" onSubmit={e => { e.preventDefault(); void submit() }}>
        {!row && <label className="grid gap-2">{tr('Client IP')}<input autoFocus required maxLength={45} value={ip} onChange={e => setIp(e.target.value)} placeholder="IPv4 / IPv6" className={field}/></label>}
        {action === 'ban' && <label className="grid gap-2">{tr('Duration')}
          <select className={field} value={minutes} onChange={e => setMinutes(e.target.value)}>
            <option value="">{tr('Permanent')}</option>
            {[15, 60, 1440, 10080, 43200].map((n, i) => <option key={n} value={n}>{['15 min', '1 h', '24 h', tr('7 days'), tr('30 days')][i]}</option>)}
          </select></label>}
        <p className="rounded-xl border border-edge-subtle bg-navy-900 p-4 text-xs leading-relaxed text-ink-secondary">{tr({
          ban: 'Everyone using this IP will lose access to the application.',
          unban: 'Access will be restored. A new scan can trigger another ban.',
          trust: 'Trusting this address clears any ban and prevents future bans.',
          untrust: 'Automatic protection will apply to this address again.',
        }[action])}</p>
        <div className="flex justify-end gap-3"><button type="button" className="audit-button" disabled={saving} onClick={close}>{tr('Cancel')}</button>
          <button disabled={saving || !ip.trim()} className={`rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${action === 'ban' ? 'bg-red-600 hover:bg-red-500' : 'bg-blue-600 hover:bg-blue-500'}`}>{tr(labels[action])}</button></div>
      </form>}
  </AdminDialog>
}

export function ScanPatterns({ close, path, saved }: { close: () => void; path?: string; saved?: () => void }) {
  const [text, setText] = useState<string>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    ipApi.patterns().then(values => {
      if (path && !values.some(value => value.toLowerCase() === path.toLowerCase())) values.unshift(path)
      setText(values.join('\n'))
    }).catch(() => setError(tr('Failed to load settings')))
  }, [path])
  const patterns = (text ?? '').split('\n').map(line => line.trim()).filter(Boolean)
  async function save() {
    if (busy || text === undefined) return
    setBusy(true)
    try { await ipApi.savePatterns(patterns); close(); saved?.() }
    catch { setError(tr('Could not save scan rules. Check the entries and try again.')); setBusy(false) }
  }
  return <AdminDialog title={tr('Automatic IP bans')} close={close} busy={busy} error={error}>
    {path && <p className="rounded-lg bg-blue-500/10 p-3 text-xs text-ink-secondary">{tr('Review the request path before saving.')} <code className="block break-all pt-1">{path}</code></p>}
    <p className="text-ink-secondary">{tr('Matching a rule permanently blocks the IP for everyone using it. Built-in protection stays active.')}</p>
    <label className="grid gap-2">{tr('Path fragments or URLs')}
      <textarea className={field + ' w-full font-mono'} rows={7} spellCheck={false} value={text ?? ''}
        placeholder={'/old-backup/\nprivate-config.php'} disabled={busy || text === undefined} onChange={e => setText(e.target.value)}/>
    </label>
    <p className="text-xs leading-relaxed text-ink-muted">{tr('One per line, up to 50. Use 4–200 characters with at least 3 letters or digits. Only the URL path is used, ignoring case. No query strings, fragments or wildcards.')}</p>
    <p className="text-xs leading-relaxed text-ink-muted">{tr('Rules apply to unrecognized paths. Application routes and core static resources are excluded.')}</p>
    <div className="flex items-center justify-end gap-3">
      <span className="mr-auto text-xs">{patterns.length} / 50</span>
      <button className="audit-button" disabled={busy} onClick={close}>{tr('Cancel')}</button>
      <button className="audit-button" disabled={busy || text === undefined || patterns.length > 50} onClick={save}>{tr('Save')}</button>
    </div>
  </AdminDialog>
}

export default function IpInventory({ initialIp, includeTrusted, setIncludeTrusted }: { initialIp: string; includeTrusted: boolean; setIncludeTrusted: (value: boolean) => void }) {
  useLocale()
  const [editing, setEditing] = useState(false)
  const [search, setSearch] = useState(initialIp)
  const [query, update] = useState({ search: initialIp, status: '', page: 1 })
  const [data, setData] = useState<IpPage>()
  const [error, setError] = useState(false)
  const [selection, select] = useState<Selection>()
  const refresh = (patch: Partial<typeof query> = {}) => { setData(undefined); setError(false); update({ ...query, ...patch }) }
  useEffect(() => {
    if (config.appMode === 'mock') return
    let active = true
    ipApi.list(query.search, query.status, query.page, includeTrusted).then(result => { if (active) setData(result) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [query, includeTrusted])
  useEffect(() => {
    const expiry = Math.min(...(data?.items ?? []).filter(r => r.blocked && r.until).map(r => Date.parse(r.until!)))
    if (!Number.isFinite(expiry)) return
    const timer = window.setTimeout(() => update(q => ({ ...q })), Math.min(2147483647, Math.max(5000, expiry - Date.now() + 500)))
    return () => window.clearTimeout(timer)
  }, [data])
  if (config.appMode === 'mock') return <p>{tr('Audit records are available when connected to the server.')}</p>
  return <section className="space-y-4">
    <div className="audit-hero rounded-2xl border border-blue-500/20 p-5 space-y-4">
      <div className="flex flex-wrap gap-4 justify-between items-center">
        <div><h2 className="flex gap-2 items-center text-lg font-semibold"><Globe size={20} className="text-blue-400"/>{tr('IP inventory')}</h2>
          <p className="text-xs text-ink-secondary mt-1 break-all">{tr('Your IP')} · {data?.current ?? '—'}</p></div>
        <div className="flex flex-wrap gap-2">
          <button className="audit-button" onClick={() => setEditing(true)}><ShieldCheck size={14}/>{tr('Automatic IP bans')}</button>
          <button className="audit-button" onClick={() => select({ action: 'ban' })}><Ban size={14}/>{tr('Block IP')}</button>
          <button className="audit-button" onClick={() => select({ action: 'trust' })}><ShieldCheck size={15}/>{tr('Trust IP')}</button>
        </div>
      </div>
      <RetentionControl/><p className="text-xs text-ink-muted">{tr('Detected scans trigger permanent bans. Statistics cover retained server logs.')}</p>
      {editing && <ScanPatterns close={() => setEditing(false)}/>}
      <label className="flex items-center gap-2 text-xs text-ink-secondary">
        <input type="checkbox" checked={includeTrusted} onChange={event => {
          setIncludeTrusted(event.target.checked)
          refresh({ page: 1, status: query.status === 'trusted' ? '' : query.status })
        }}/>
        {tr('Include trusted IP addresses')}
      </label>
      {!!data?.configured.length && <div className="flex flex-wrap gap-2 text-xs items-center">{tr('Trusted via configuration')}{data.configured.map(ip => <code key={ip} className="text-emerald-400 break-all">{ip}</code>)}</div>}
    </div>
    <div className="rounded-2xl border border-edge-subtle bg-navy-800 overflow-hidden">
      <form className="flex gap-2 flex-wrap p-4 items-center" onSubmit={e => { e.preventDefault(); refresh({ search: search.trim(), page: 1 }) }}>
        <input aria-label={tr('Client IP')} className={field + ' flex-1 basis-36'} maxLength={45} placeholder={tr('Client IP')} value={search} onChange={e => setSearch(e.target.value)}/>
        <button className="audit-button" aria-label={tr('Search')}><Search size={16}/></button>
        <button type="button" className="audit-button" aria-label={tr('Refresh')} onClick={() => refresh()}><RefreshCw size={15} className={!data && !error ? 'animate-spin' : ''}/></button>
        <div className="flex flex-wrap gap-1">{Object.entries({ '': 'All', blocked: 'Blocked', trusted: 'Trusted', scans: 'Scans' }).map(([status, title]) =>
          <button key={status} type="button" aria-pressed={status === query.status} onClick={() => {
            if (status === 'trusted') setIncludeTrusted(true)
            refresh({ status, page: 1, search: search.trim() })
          }}
            className="text-xs rounded-lg py-2 px-3 text-ink-secondary hover:bg-navy-700 aria-pressed:bg-blue-500/15 aria-pressed:text-blue-400">{tr(title)}</button>)}</div>
      </form>
      {error && <p role="alert" className="p-4 text-red-400">{tr('Unable to load audit logs')}</p>}
      {data && <p className="bg-navy-900/50 px-5 py-2 text-xs text-ink-muted">{tr('IP addresses')} · {data.total}</p>}
      {data?.items.length === 0 && <p className="p-6 text-center text-sm text-ink-muted">{tr('No results')}</p>}
      {data?.items.map(row => <article key={row.ip} className="grid gap-4 items-center xl:grid-cols-[minmax(0,1.4fr)_1fr_1fr_auto] p-5 border-t border-edge-subtle hover:bg-navy-700/40 text-xs">
        <div><button onClick={() => select({ row, action: 'details' })} className="text-left font-mono text-sm break-all hover:text-blue-400">{row.ip}</button>
          <p className="mt-1 text-ink-muted">{row.self && tr('Your IP') + ' · '}{time(row.last)}</p></div>
        <button className="flex gap-2 items-center hover:text-blue-400" onClick={() => select({ row, action: 'details' })}><Fingerprint size={16} className="text-blue-400"/>{tr('Requests')} · {row.count}<span className={row.scans ? 'text-orange-400' : 'text-ink-muted'}>{tr('Scans')} · {row.scans}</span></button>
        <div className={row.blocked ? 'text-red-400' : row.trusted ? 'text-emerald-400' : 'text-ink-secondary'}>
          <span className="inline-flex items-center gap-2 font-medium"><span className="h-2 w-2 rounded-full bg-current"/>{tr(row.blocked ? row.automatic ? 'Automatic ban' : 'Blocked' : row.trusted ? 'Trusted' : 'Allowed')}</span>
          {row.blocked && <p className="mt-1">{row.until ? time(row.until) : tr('Permanent')}</p>}
        </div>
        <div className="flex gap-2 flex-wrap justify-start xl:justify-end">
          {!row.locked && <button className="audit-button" onClick={() => select({ row, action: row.trusted ? 'untrust' : 'trust' })}><ShieldCheck size={14}/>{tr(row.trusted ? labels.untrust : labels.trust)}</button>}
          {!row.trusted && !row.self && <button className="audit-button" onClick={() => select({ row, action: row.blocked ? 'unban' : 'ban' })}>{row.blocked ? <Unlock size={14}/> : <Ban size={14}/>}{tr(row.blocked ? 'Unblock' : 'Block')}</button>}
        </div>
      </article>)}
      <Pages page={query.page} more={query.page * 25 < (data?.total ?? 0)} move={page => refresh({ page })}/>
    </div>
    {selection && <IpDialog selection={selection} close={() => select(undefined)} saved={() => { select(undefined); refresh({ page: 1 }) }}/>}
  </section>
}
