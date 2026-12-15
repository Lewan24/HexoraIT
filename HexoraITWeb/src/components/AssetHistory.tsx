import { useEffect, useState } from 'react'
import { assetsApi } from '../api/resources'
import type { AssetHistoryPage } from '../api/types'
import { useApp } from '../context/useApp'
import { locale, tr } from '../i18n'

const fieldNames: Record<string, string> = {
  TechnicalOwner: 'Technical owner', Ip: 'IP Address', Serial: 'Serial Number', SortIndex: 'Display order',
}
function displayValue(field: string, value: string | null) {
  if (value == null || value === '') return tr('No value')
  if (field === 'Status') return tr('asset-status-' + value)
  if (field === 'Starred') return tr(value === 'true' ? 'Yes' : 'No')
  return ['Type', 'Criticality'].includes(field) ? tr(value) : value
}

const button = 'rounded-lg border border-edge-default px-3 py-2 text-sm text-ink-link hover:bg-navy-700 disabled:opacity-50'

export default function AssetHistory({ assetId }: { assetId: string }) {
  const { canRead } = useApp()
  const [page, setPage] = useState(1)
  const [history, setHistory] = useState<AssetHistoryPage>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    assetsApi.history(assetId, page).then(data => { if (active) setHistory(data) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [assetId, page, attempt])

  if (failed) return <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-amber-400">
    {tr('Failed to load device history.')}
    <button className={button} onClick={() => { setFailed(false); setAttempt(n => n + 1) }}>{tr('Retry')}</button>
  </div>
  if (!history || history.page !== page) return <p role="status">{tr('Loading…')}</p>

  const date = (value: string) => new Date(value).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })
  const items = history.items.filter(item => !item.operationNumber || canRead('operations'))
  return <section aria-label={tr('History')} className="space-y-4">
    <p className="text-xs leading-relaxed text-ink-secondary">
      {tr('Device activity since {{date}}.', { date: date(history.activitySince) })}{' '}
      {canRead('operations') && tr('Events from currently linked IT operations may be older.')}
    </p>
    {!items.length && <p role="status" className="text-sm text-ink-muted">{tr('No events in the available history.')}</p>}
    <ol className="ml-2 border-l border-edge-default pl-5">
      {items.map(item => <li key={item.id} className="relative pb-4 last:pb-0">
        <span className="absolute -left-[25px] top-5 size-2 rounded-full bg-blue-400" />
        <div className="space-y-2 rounded-xl border border-edge-default bg-navy-800 p-4 text-sm wrap-anywhere">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-medium text-ink-primary">{item.operationNumber
              ? [item.operationNumber, tr(item.action), item.operationStatus && tr(item.operationStatus)].filter(Boolean).join(' · ')
              : tr('org-activity-action-' + item.action)}</h3>
            <time className="text-xs tabular-nums text-ink-muted" dateTime={item.occurredAt}>{date(item.occurredAt)}</time>
          </div>
          <p className="text-xs text-ink-secondary">{item.actorName || tr('Unknown author')}</p>
          {!!item.changes?.length && <dl className="divide-y divide-edge-default">
            {item.changes.map(({ field, oldValue, newValue }) => <div key={field} className="py-2">
              <dt className="mb-1 text-xs text-ink-secondary">{tr(fieldNames[field] ?? field)}</dt>
              <dd className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 whitespace-pre-wrap">
                <span className="min-w-0 text-ink-secondary"><span className="sr-only">{tr('Previous value')} </span>{displayValue(field, oldValue)}</span>
                <span aria-hidden="true" className="text-ink-muted">→</span>
                <span className="min-w-0 font-medium text-ink-primary"><span className="sr-only">{tr('New value')} </span>{displayValue(field, newValue)}</span>
              </dd>
            </div>)}
          </dl>}
          {item.changedFields.some(field => !item.changes?.some(c => c.field === field)) &&
            <ul aria-label={tr('Changed fields')} className="flex flex-wrap gap-1">
              {item.changedFields.filter(field => !item.changes?.some(c => c.field === field)).map(field =>
                <li key={field} className="rounded-md bg-navy-700 px-2 py-1 text-xs text-ink-secondary">
                  {tr(fieldNames[field] ?? field)}
                </li>)}
            </ul>}
        </div>
      </li>)}
    </ol>
    {(page > 1 || history.hasMore) && <div className="flex items-center justify-between gap-2">
      <button className={button} disabled={page === 1} onClick={() => setPage(page - 1)}>{tr('Previous')}</button>
      <span className="text-xs text-ink-muted">{page}</span>
      <button className={button} disabled={!history.hasMore} onClick={() => setPage(page + 1)}>{tr('Next')}</button>
    </div>}
  </section>
}
