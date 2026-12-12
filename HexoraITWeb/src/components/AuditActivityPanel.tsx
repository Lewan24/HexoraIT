import { useEffect, useState } from 'react'
import { auditJournalApi as api } from '../api/auditJournal'
import { locale, tr, useLocale } from '../i18n'
import { auditActionLabel, auditActionOptions, auditOutcomeLabel } from '../lib/auditEventLabels'
import AuditHelp from './AuditHelp'

const frame = 'space-y-6 rounded-xl border border-edge-subtle bg-navy-800 p-4 sm:p-6'
const action = 'rounded-lg border border-edge-default px-3 py-2 text-sm text-ink-primary hover:bg-navy-700 disabled:opacity-50'
const field = 'rounded-lg border border-edge-default bg-navy-900 px-3 py-2 text-sm text-ink-primary'

export default function AuditActivityPanel({ org, audit }: { org: string; audit: string }) {
  useLocale()
  const [operation, setOperation] = useState('')
  const [outcome, setOutcome] = useState('')
  const [history, setHistory] = useState<number[]>([])
  const [result, setResult] = useState<Awaited<ReturnType<typeof api.entries>>>()
  const [chain, setChain] = useState<Awaited<ReturnType<typeof api.verify>>>()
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
        <h2 className="text-lg font-semibold">{tr('Audit activity log')}</h2>
        <AuditHelp label="Audit activity log" hint="Filter operations such as file downloads or denied access. Chain verification checks the integrity of retained events." />
      </div>
      <button type="button" className={action} disabled={busy} onClick={() => void verify()}>{tr('Verify event chain')}</button>
    </header>
    {chain && <div className="space-y-1 break-all text-sm" role="status">
      <p className={chain.valid ? 'text-ink-primary' : 'text-red-400'}>{tr(chain.valid ? 'Event chain verified.' : 'Event chain verification failed.')}</p>
      <p className="text-ink-muted">{tr('Events checked')} {chain.checked} · {tr('Retained through event')} {chain.retainedThrough}</p>
      <p className="text-xs text-ink-muted">{tr('Anchor hash')} {chain.anchorHash}</p>
      <p className="text-xs text-ink-muted">{tr('Latest hash')} {chain.headHash}</p>
    </div>}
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
      {result?.items.map(event => <li key={event.sequence} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-4 text-sm">
        <div className="min-w-0 space-y-1">
          <p className="font-medium">{tr(auditActionLabel(event.operation))}</p>
          {event.resourceId && <p className="break-all font-mono text-xs text-ink-muted" title={tr('Resource ID')}>{event.resourceId}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-navy-700 px-3 py-1 text-xs">{tr(auditOutcomeLabel(event.outcome))}</span>
        <p className="break-all text-xs text-ink-muted">
          <time dateTime={event.at}>{new Date(event.at).toLocaleString(locale())}</time> · {event.operation.startsWith('public_')
            ? tr('Public link') : event.actor ?? event.actorId ?? tr('Unknown user')}
        </p>
        </div>
      </li>)}
    </ol>
    <div className="flex gap-2">
      {history.length > 0 && <button type="button" className={action} onClick={() => { setResult(undefined); setHistory(previous => previous.slice(0, -1)) }}>{tr('Previous')}</button>}
      {result?.next && <button type="button" className={action} onClick={() => { const next = result.next!; setResult(undefined); setHistory(previous => [...previous, next]) }}>{tr('Next')}</button>}
    </div>
  </section>
}
