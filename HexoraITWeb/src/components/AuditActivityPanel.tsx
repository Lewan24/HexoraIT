import { useEffect, useState } from 'react'
import { Activity, ChevronRight, ShieldCheck } from 'lucide-react'
import { auditJournalApi as api } from '../api/auditJournal'
import { locale, tr, useLocale } from '../i18n'
import { auditActionLabel, auditActionOptions, auditOutcomeLabel } from '../lib/auditEventLabels'
import AuditHelp from './AuditHelp'
import { AuditActions, AuditDialog } from './AuditOverlays'

const frame = 'space-y-6 rounded-2xl border border-edge-subtle bg-navy-800 p-4 sm:p-6'
const action = 'rounded-lg border border-edge-default px-3 py-2 text-sm text-ink-primary hover:bg-navy-700 disabled:opacity-50'
const field = 'rounded-lg border border-edge-default bg-navy-900 px-3 py-2 text-sm text-ink-primary'

export default function AuditActivityPanel({ org, audit }: { org: string; audit: string }) {
  useLocale()
  const [operation, setOperation] = useState('')
  const [outcome, setOutcome] = useState('')
  const [history, setHistory] = useState<number[]>([])
  const [result, setResult] = useState<Awaited<ReturnType<typeof api.entries>>>()
  const [chain, setChain] = useState<Awaited<ReturnType<typeof api.verify>>>()
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof api.entries>>['items'][number]>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const before = history.at(-1)
  useEffect(() => {
    let current = true
    api.entries(org, audit, operation, outcome, before).then(value => {
      if (current) { setResult(value); setError('') }
    }).catch(failure => { if (current) setError(failure instanceof Error ? failure.message : tr('Request failed')) })
    return () => { current = false }
  }, [org, audit, operation, outcome, before])

  const verify = async () => {
    setBusy(true)
    try { setChain(await api.verify(org, audit)) }
    catch (failure) { setError(failure instanceof Error ? failure.message : tr('Request failed')) }
    finally { setBusy(false) }
  }
  return <section className={frame} aria-label={tr('Audit activity log')}>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-1">
        <h2 className="inline-flex items-center gap-2 text-lg font-semibold"><Activity size={19} aria-hidden="true" />{tr('Audit activity log')}</h2>
        <AuditHelp label="Audit activity log" hint="Filter operations such as file downloads or denied access. Chain verification checks the integrity of retained events." />
      </div>
      <AuditActions context={tr('Audit activity log')} items={[{ label: 'Verify event chain', icon: ShieldCheck, disabled: busy, run: () => void verify() }]} />
    </header>
    {chain && <AuditDialog title={tr('Verify event chain')} close={() => setChain(undefined)}>
      <div className="space-y-3 break-all rounded-xl bg-navy-900 p-4 text-sm" role="status">
      <p className={chain.valid ? 'text-ink-primary' : 'text-red-400'}>{tr(chain.valid ? 'Event chain verified.' : 'Event chain verification failed.')}</p>
      <p className="text-ink-muted">{tr('Events checked')} {chain.checked} · {tr('Retained through event')} {chain.retainedThrough}</p>
      <p className="text-xs text-ink-muted">{tr('Anchor hash')} {chain.anchorHash}</p>
      <p className="text-xs text-ink-muted">{tr('Latest hash')} {chain.headHash}</p>
      </div>
    </AuditDialog>}
    <div className="grid gap-4 rounded-lg bg-navy-900/60 p-4 sm:grid-cols-2">
      <label className="grid min-w-0 gap-1.5 text-sm text-ink-muted">{tr('Event type')}
      <select value={operation} className={field + ' min-w-0'}
        onChange={event => { setOperation(event.target.value); setHistory([]); setResult(undefined) }}>
        <option value="">{tr('All events')}</option>
        {auditActionOptions.filter(value => !['open', 'authenticate', 'preview', 'download', 'archive', 'logout'].includes(value))
          .map(value => <option key={value} value={value}>{tr(auditActionLabel(value))}</option>)}
        {['open', 'authenticate', 'preview', 'download', 'archive', 'logout'].map(value =>
          <option key={value} value={'public_' + value}>{tr('Public link')} · {tr(auditActionLabel(value))}</option>)}
      </select>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm text-ink-muted">{tr('Outcome')}
      <select value={outcome} className={field + ' min-w-0'}
        onChange={event => { setOutcome(event.target.value); setHistory([]); setResult(undefined) }}>
        <option value="">{tr('All outcomes')}</option>
        {['success', 'denied', 'error', 'aborted', 'integrity_failed'].map(value => <option key={value} value={value}>{tr(auditOutcomeLabel(value))}</option>)}
      </select>
      </label>
    </div>
    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    {!result && !error && <p role="status" className="text-sm text-ink-muted">{tr('Loading…')}</p>}
    {result?.items.length === 0 && <p className="text-sm text-ink-muted">{tr('No matching events.')}</p>}
    <ol className="divide-y divide-edge-subtle">
      {result?.items.map(event => <li key={event.sequence}>
        <button type="button" className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl py-3.5 text-start hover:bg-navy-700/40" onClick={() => setDetail(event)}>
          <span className="min-w-0 space-y-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="break-words text-sm font-medium">{tr(auditActionLabel(event.operation))}</span>
              <span className="rounded-full bg-navy-700 px-2.5 py-1 text-xs">{tr(auditOutcomeLabel(event.outcome))}</span>
            </span>
            <span className="block break-words text-xs text-ink-muted">
              <time dateTime={event.at}>{new Date(event.at).toLocaleString(locale())}</time> · {event.operation.startsWith('public_')
                ? tr('Public link') : event.actor ?? event.actorId ?? tr('Unknown user')}
            </span>
          </span>
          <ChevronRight className="text-ink-muted" size={16} aria-hidden="true" />
        </button>
      </li>)}
    </ol>
    {detail && <AuditDialog title={tr(auditActionLabel(detail.operation))} close={() => setDetail(undefined)} size="compact">
      <dl className="grid gap-4 break-words text-sm">
        <div><dt className="text-ink-muted">{tr('Outcome')}</dt><dd>{tr(auditOutcomeLabel(detail.outcome))}</dd></div>
        <div><dt className="text-ink-muted">{tr('Date and time')}</dt><dd><time dateTime={detail.at}>{new Date(detail.at).toLocaleString(locale())}</time></dd></div>
        <div><dt className="text-ink-muted">{tr('Source')}</dt><dd>{detail.operation.startsWith('public_') ? tr('Public link') : detail.actor ?? detail.actorId ?? tr('Unknown user')}</dd></div>
        {detail.resourceId && <div><dt className="text-ink-muted">{tr('Resource ID')}</dt><dd className="break-all font-mono">{detail.resourceId}</dd></div>}
      </dl>
    </AuditDialog>}
    <div className="flex gap-2">
      {history.length > 0 && <button type="button" className={action} onClick={() => { setResult(undefined); setHistory(previous => previous.slice(0, -1)) }}>{tr('Previous')}</button>}
      {result?.next && <button type="button" className={action} onClick={() => { const next = result.next!; setResult(undefined); setHistory(previous => [...previous, next]) }}>{tr('Next')}</button>}
    </div>
  </section>
}
