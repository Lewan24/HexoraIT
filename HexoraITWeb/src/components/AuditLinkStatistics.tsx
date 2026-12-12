import { useEffect, useState } from 'react'
import { auditSharingApi as api, type ShareFilters, type ShareLink, type ShareStatistics } from '../api/auditSharing'
import { locale, tr, useLocale } from '../i18n'
import { auditActionLabel, auditActionOptions, auditOutcomeLabel, auditOutcomeOptions } from '../lib/auditEventLabels'
import { saveTransfer } from '../lib/browserDownload'

const panel = 'space-y-4 rounded-xl border border-edge-subtle bg-navy-800 p-4'
const action = 'rounded-lg border border-edge-default px-3 py-2 text-sm text-ink-primary hover:bg-navy-700 disabled:opacity-50'
const field = 'w-full rounded-lg border border-edge-default bg-navy-900 px-3 py-2 text-sm text-ink-primary'
const initial: ShareFilters = { from: '', to: '', ip: '', action: '', outcome: '' }

export default function AuditLinkStatistics({ org, audit, link, close }: { org: string; audit: string; link: ShareLink; close: () => void }) {
  useLocale()
  const [draft, setDraft] = useState(initial)
  const [filters, setFilters] = useState(initial)
  const [metrics, setMetrics] = useState<ShareStatistics>()
  const [events, setEvents] = useState<Awaited<ReturnType<typeof api.events>>>()
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    api.statistics(org, audit, link.id, filters, controller.signal).then(result => { if (!controller.signal.aborted) setMetrics(result) })
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : tr('Request failed')) })
    return () => controller.abort()
  }, [org, audit, link.id, filters])
  useEffect(() => {
    const controller = new AbortController()
    api.events(org, audit, link.id, filters, page, controller.signal).then(result => { if (!controller.signal.aborted) setEvents(result) })
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : tr('Request failed')) })
    return () => controller.abort()
  }, [org, audit, link.id, filters, page])

  const save = async () => {
    const controller = new AbortController()
    setExporting(true)
    try { await saveTransfer('audit-link-events.csv', () => api.csv(org, audit, link.id, filters, controller.signal), controller.signal) }
    catch (failure) { setError(failure instanceof Error ? failure.message : tr('Request failed')) }
    finally { setExporting(false) }
  }
  return <section className={panel} aria-label={tr('Link statistics')}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">{tr('Link statistics')} · {link.name}</h3>
      <div className="flex gap-2">
        <button type="button" className={action} disabled={exporting} onClick={() => void save()}>{tr('Export CSV')}</button>
        <button type="button" className={action} onClick={close}>{tr('Close')}</button>
      </div>
    </header>
    <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={event => {
      event.preventDefault()
      setError('')
      setMetrics(undefined)
      setEvents(undefined)
      setFilters({ ...draft })
      setPage(1)
    }}>
      {([['from', 'From date', 'date'], ['to', 'To date', 'date'], ['ip', 'IP address', 'text']] as const).map(([key, title, type]) =>
        <label key={key} className="text-sm">{tr(title)}<input type={type} className={field} value={draft[key]}
          onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value }))} /></label>)}
      <label className="text-sm">{tr('Event type')}<select className={field} value={draft.action}
        onChange={event => setDraft(previous => ({ ...previous, action: event.target.value }))}>
        <option value="">{tr('All events')}</option>
        {auditActionOptions.map(value => <option key={value} value={value}>{tr(auditActionLabel(value))}</option>)}
      </select></label>
      <label className="text-sm">{tr('Outcome')}<select className={field} value={draft.outcome}
        onChange={event => setDraft(previous => ({ ...previous, outcome: event.target.value }))}>
        <option value="">{tr('All outcomes')}</option>
        {auditOutcomeOptions.map(value => <option key={value} value={value}>{tr(auditOutcomeLabel(value))}</option>)}
      </select></label>
      <button type="submit" className={action}>{tr('Apply filters')}</button>
    </form>
    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    {!metrics && !error && <p role="status" className="text-sm text-ink-muted">{tr('Loading…')}</p>}
    {metrics && <StatisticsContents data={metrics} />}
    {events?.items.length === 0 && <p className="text-sm text-ink-muted">{tr('No matching events.')}</p>}
    {events && events.items.length > 0 && <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-ink-muted"><tr>
          {['Date', 'Event type', 'Outcome', 'IP address', 'User-Agent'].map(label => <th key={label} scope="col" className="px-2 py-2 font-medium">{tr(label)}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-edge-subtle">
          {events.items.map(event => <tr key={event.id}>
            <td className="whitespace-nowrap px-2 py-2"><time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString(locale())}</time></td>
            <td className="px-2 py-2">{tr(auditActionLabel(event.action))}</td>
            <td className="px-2 py-2">{tr(auditOutcomeLabel(event.outcome))}</td>
            <td className="px-2 py-2">{event.targetAddress ?? event.address}</td>
            <td className="max-w-64 break-all px-2 py-2 text-xs text-ink-muted">{event.userAgent}</td>
          </tr>)}
        </tbody>
      </table>
    </div>}
    <div className="flex gap-2">
      {page > 1 && <button type="button" className={action} onClick={() => setPage(current => current - 1)}>{tr('Previous')}</button>}
      {events?.more && <button type="button" className={action} onClick={() => setPage(current => current + 1)}>{tr('Next')}</button>}
    </div>
  </section>
}

function StatisticsContents({ data }: { data: ShareStatistics }) {
  const values = [
    ['Views', data.views], ['Successful authentications', data.successfulLogins], ['Failed authentications', data.failedLogins],
    ['Unique IP addresses', data.uniqueAddresses], ['Files downloaded', data.filesDownloaded],
    ['Archives downloaded', data.archivesDownloaded], ['Active IP blocks', data.activeBlocks],
  ] as const
  const peak = Math.max(1, ...data.timeline.map(day => day.views + day.downloads + day.failedLogins))
  return <>
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {values.map(([label, count]) => <div key={label} className="rounded-lg border border-edge-subtle p-3">
        <dt className="text-xs text-ink-muted">{tr(label)}</dt><dd className="text-lg font-semibold tabular-nums">{count.toLocaleString(locale())}</dd>
      </div>)}
      {data.lastActivity && <div className="rounded-lg border border-edge-subtle p-3"><dt className="text-xs text-ink-muted">{tr('Last activity')}</dt>
        <dd className="text-sm"><time dateTime={data.lastActivity}>{new Date(data.lastActivity).toLocaleString(locale())}</time></dd></div>}
    </dl>
    {data.timeline.length > 0 && <figure className="space-y-2 overflow-x-auto">
      <figcaption className="font-medium">{tr('Daily activity')}</figcaption>
      <div className="flex gap-3 text-xs text-ink-muted">
        <span className="text-blue-400">{tr('Views')}</span><span className="text-emerald-400">{tr('Downloads')}</span><span className="text-amber-400">{tr('Failed authentications')}</span>
      </div>
      <div className="flex min-w-max items-end gap-2">
        {data.timeline.map(day => {
          const label = new Date(day.day).toLocaleDateString(locale(), { month: 'numeric', day: 'numeric', timeZone: 'UTC' })
          const caption = [label, tr('Views') + ' ' + day.views, tr('Downloads') + ' ' + day.downloads,
            tr('Failed authentications') + ' ' + day.failedLogins].join(' · ')
          return <div key={day.day} className="flex w-10 flex-col items-center text-xs text-ink-muted" title={caption} aria-label={caption} role="img">
            <div className="flex h-24 w-5 flex-col justify-end">
              <div className="bg-amber-400" style={{ height: day.failedLogins / peak * 100 + '%' }} />
              <div className="bg-emerald-400" style={{ height: day.downloads / peak * 100 + '%' }} />
              <div className="bg-blue-400" style={{ height: day.views / peak * 100 + '%' }} />
            </div>
            <time dateTime={day.day}>{label}</time>
          </div>
        })}
      </div>
    </figure>}
  </>
}
