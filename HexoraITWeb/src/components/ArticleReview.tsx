import { config } from '../../config'
import { download } from '../lib/stocktake'
import { useState } from 'react'
import { CalendarClock, FileDown, History, Plus, X } from 'lucide-react'
import { knowledgeApi } from '../api/resources'
import type { ArticleCommand, ArticleRecord, ArticleSettings, KnowledgeArticle, ProcedureStep } from '../api/types'
import { useApp } from '../context/useApp'
import { locale, tr } from '../i18n'
import { reviewStatus } from '../lib/articleReviews'
import { dashboardDay, formatDashboardDay, localDashboardDay } from '../lib/dashboardDates'

const input = 'mt-1 block w-full min-w-0 rounded-lg border border-edge-default bg-navy-700 p-2 text-sm text-ink-primary'
const button = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-edge-default px-3 py-1.5 text-xs font-medium text-ink-link hover:bg-navy-700 disabled:opacity-50'
const panel = 'space-y-3 rounded-xl border border-edge-default bg-navy-900/40 p-3 text-xs text-ink-secondary'
const states = { draft: 'Draft', pending: 'Awaiting approval', published: 'Published', retired: 'Retired' }
const time = (date: string) => new Date(date).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })

export function ReviewEditor({ value, change, fixedDraft }: {
  value: ArticleSettings; change: (settings: ArticleSettings) => void; fixedDraft: boolean
}) {
  const update = (patch: Partial<ArticleSettings>) => change({ ...value, ...patch })
  return <section className={panel}>
    <h3 className="flex items-center gap-2 text-sm font-medium text-ink-primary"><CalendarClock size={16} />{tr('Documentation reviews')}</h3>
    <div className="grid gap-3 sm:grid-cols-3">
      <label>{tr('Article owner')}<input className={input} value={value.owner} maxLength={200} onChange={e => update({ owner: e.target.value })} /></label>
      <label>{tr('Review every (days)')}<input type="number" min={1} max={3650} placeholder={tr('No cycle')} className={input} value={value.reviewDays ?? ''}
        onChange={e => update({ reviewDays: e.target.value ? Number(e.target.value) : null })} /></label>
      <label>{tr('Next review')}<input type="date" className={input} value={value.nextReview ?? ''} onChange={e => update({ nextReview: e.target.value || null })} /></label>
    </div>
    <p>{tr('A date overrides the cycle once. Clear it to calculate the deadline from the last verification or today.')}</p>
    <label className="block">{tr('Reason for change')}<input className={input} maxLength={500} value={value.reason} onChange={e => update({ reason: e.target.value })} /></label>
    {fixedDraft ? <p>{tr('Saved as a draft for editors only.')}</p> :
      <label className="flex items-center gap-2"><input type="checkbox" checked={value.draft} onChange={e => update({ draft: e.target.checked })} />{tr('Save as draft for editors only')}</label>}
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-edge-default pt-3">
      <h3 className="font-medium text-ink-primary">{tr('Procedure steps')} ({value.steps.length})</h3>
      <button type="button" className={button} disabled={value.steps.length >= 100}
        onClick={() => update({ steps: [...value.steps, { instruction: '', responsible: '' }] })}><Plus size={14} />{tr('Add step')}</button>
    </div>
    {value.steps.map((step, index) => <div key={index} className="grid grid-cols-[1fr_auto] items-end gap-2 sm:grid-cols-[2fr_1fr_auto]">
      <label className="col-span-2 sm:col-span-1">{index + 1}. {tr('Instruction')}<input required pattern=".*\S.*" maxLength={500} className={input} value={step.instruction}
        onChange={e => update({ steps: value.steps.map((s, i) => i === index ? { ...s, instruction: e.target.value } : s) })} /></label>
      <label>{tr('Contact (optional)')}<input maxLength={150} className={input} value={step.responsible}
        onChange={e => update({ steps: value.steps.map((s, i) => i === index ? { ...s, responsible: e.target.value } : s) })} /></label>
      <button type="button" aria-label={tr('Remove step')} className={button} onClick={() => update({ steps: value.steps.filter((_, i) => i !== index) })}><X size={14} /></button>
    </div>)}
  </section>
}

export function ReviewLabel({ article }: { article: KnowledgeArticle }) {
  const status = reviewStatus(article, localDashboardDay(new Date()))
  const day = dashboardDay(article.nextReview ?? '')
  return <div className="flex flex-wrap items-center gap-2 text-xs">
    <span className="rounded-md bg-navy-700 px-2 py-1">{tr(states[article.state ?? 'published'])} · v{article.version ?? 1}</span>
    {status && article.state !== 'pending' && <span className={status === 'Upcoming review' ? 'text-ink-link' : 'text-orange-400'}>{tr(status)}</span>}
    {day != null && article.state !== 'retired' && <span>{tr('Next review')} · {formatDashboardDay(day, locale())}</span>}
    {article.owner && <span className="wrap-anywhere">{article.owner}</span>}
  </div>
}

function Differences({ record, article }: { record: ArticleRecord; article: KnowledgeArticle }) {
  const lines = (a: typeof record.snapshot | KnowledgeArticle) =>
    [a.title, a.category, a.tags.join(', '), ...a.content.split('\n'), ...(a.steps ?? []).map(s => [s.instruction, s.responsible.trim()].filter(Boolean).join(' · '))]
  const old = lines(record.snapshot), current = lines(article)
  let start = 0, end = 0
  while (start < old.length && old[start] === current[start]) start++
  while (end < Math.min(old.length, current.length) - start && old[old.length - end - 1] === current[current.length - end - 1]) end++
  if (start === old.length && start === current.length) return <p>{tr('Content unchanged')}</p>
  return <div className="max-h-60 overflow-auto whitespace-pre-wrap break-words">
    <p>{tr('Selected version → current version')}</p>
    <div className="bg-red-500/10 p-2">{old.slice(start, old.length - end).map(v => '− ' + v).join('\n')}</div>
    <div className="bg-green-500/10 p-2">{current.slice(start, current.length - end).map(v => '+ ' + v).join('\n')}</div>
  </div>
}

type ProcedureProps = {
  article: KnowledgeArticle; busy: boolean
  run: (action: () => Promise<void>, failure: string) => Promise<void>
}

function Step({ step, index }: { step: ProcedureStep; index: number }) {
  const contact = step.responsible.trim()
  return <div className="flex min-w-0 flex-1 items-start gap-3">
    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-blue-500/15 text-sm font-bold tabular-nums text-ink-link">{index + 1}</span>
    <div className="min-w-0 pt-1 wrap-anywhere">
      <p className="whitespace-pre-wrap text-[15px] leading-6 text-ink-primary">{step.instruction}</p>
      {contact && <p className="mt-1.5 text-sm text-ink-secondary"><span className="font-medium text-ink-link">{tr('Contact')}</span> · {contact}</p>}
    </div>
  </div>
}

export function ProcedureSteps({ article, busy, run }: ProcedureProps) {
  const steps = article.steps ?? []
  const exportPdf = () => run(async () => {
    const version = article.version ?? 1
    if (config.appMode === 'mock') {
      const { printProcedure } = await import('../lib/printProcedure')
      return printProcedure(article, tr(states[article.state ?? 'published']))
    }
    const pdf = await knowledgeApi.procedurePdf(article.id, version, locale() === 'pl-PL' ? 'pl' : 'en')
    const name = article.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 100)
    download(pdf, `${name || 'HexoraIT'}-v${version}.pdf`)
  }, tr('Failed to generate PDF. Reload the article and try again.'))
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-semibold text-ink-primary">{tr('Procedure steps')} <span className="text-sm text-ink-muted">({steps.length})</span></h3>
      <button type="button" className={button} disabled={busy} onClick={exportPdf}><FileDown size={16}/>{tr('Download guide as PDF')}</button>
    </div>
    <ol className="space-y-2">
      {steps.map((step, index) => <li key={index} className="rounded-xl border border-edge-default bg-navy-900/40 p-3 sm:p-4">
        <Step step={step} index={index} />
      </li>)}
    </ol>
  </section>
}

export function ReviewPanel({ article: a, writable, busy, run }: ProcedureProps & { writable: boolean }) {
  const { articleCommand } = useApp()
  const [history, setHistory] = useState<ArticleRecord[]>()
  const [page, setPage] = useState(1)
  const state = a.state ?? 'published'
  const load = async (target: number) => {
    const rows = await knowledgeApi.history(a.id, target)
    setHistory(rows)
    setPage(target)
  }
  const browse = (target: number) => run(() => load(target), tr('Failed to load history'))
  const act = (command: ArticleCommand) => run(async () => {
    await articleCommand(a.id, { ...command, changeToken: a.changeToken })
    if (history || command.action === 'start') await load(command.action === 'confirm' ? page : 1)
  }, tr('Action failed. Reload the article and try again.'))
  const action = (name: ArticleCommand['action'], label: string, warning?: string) =>
    <button className={button} disabled={busy} onClick={() => { if (!warning || window.confirm(tr(warning))) void act({ action: name }) }}>{tr(label)}</button>
  return <section className={panel}>
    <ReviewLabel article={a} />
    <p>{tr('Last verified')} · {a.verifiedAt ? time(a.verifiedAt) : tr('Never')}
      {a.reviewDays && ' · ' + tr('Every {{days}} days', { days: a.reviewDays })}</p>
    {writable && <div className="flex flex-wrap gap-2">
      {state === 'published' && <>
        {action('verify', 'Confirm up to date', 'Confirm verification and reset the next deadline using the cycle?')}
        {!!a.steps?.length && action('start', 'Start procedure')}
        {action('retire', 'Retire', 'Withdraw this article from readers?')}
      </>}
      {state === 'draft' && action('submit', 'Submit for approval')}
      {state === 'pending' && action('publish', 'Approve and publish', 'I checked the content and links. Publish to everyone with read access to this article?')}
      {(state === 'pending' || state === 'retired') && action('draft', 'Return to draft')}
      <button disabled={busy} className={button} aria-expanded={!!history} onClick={() => history ? setHistory(undefined) : void browse(1)}>
        <History size={14} />{tr('Versions and reports')}</button>
    </div>}
    {writable && history && <div className="space-y-2">
      {!history.length && <p>{tr('No events in the available history.')}</p>}
      {history.map(r => <details key={r.id} open={r.kind === 'run' && r.confirmations.length < r.snapshot.steps.length} className="space-y-2 rounded-lg bg-navy-800 p-3">
        <summary className="cursor-pointer font-medium text-ink-primary">
          {r.kind === 'run' ? tr('Procedure report') + ' ' + r.confirmations.length + '/' + r.snapshot.steps.length :
            r.kind === 'verified' ? tr('Verified') : tr(states[r.snapshot.state ?? 'published'])} · v{r.version} · {time(r.at)} · {r.actor || tr('Unknown author')}
        </summary>
        {r.reason && <p className="wrap-anywhere">{r.reason}</p>}
        {r.kind === 'run' ? <>
          <p className="font-semibold">{r.snapshot.title}</p>
          <p className="whitespace-pre-wrap">{r.snapshot.content}</p>
          {r.snapshot.steps.map((s, i) => {
            const done = r.confirmations[i]
            return <div key={i} className="flex flex-wrap items-center justify-between gap-2 border-t border-edge-subtle pt-2">
              <Step step={s} index={i} />
              {done ? <span className="text-green-500">✓ {done.actor} · {time(done.at)}</span> :
                i === r.confirmations.length && <button className={button} disabled={busy} onClick={() => void act({ action: 'confirm', recordId: r.id, step: i })}>{tr('Confirm step')}</button>}
            </div>
          })}
        </> : <>
          <Differences record={r} article={a} />
          {r.kind !== 'verified' && r.version !== a.version && <button className={button} disabled={busy} onClick={() => {
            const reason = window.prompt(tr('Reason for restoring this version as a draft'))?.trim()
            if (reason) void act({ action: 'restore', recordId: r.id, reason })
          }}>{tr('Restore as draft')}</button>}
        </>}
      </details>)}
      <div className="flex justify-between">
        <button className={button} disabled={busy || page === 1} onClick={() => void browse(page - 1)}>{tr('Previous')}</button>
        <button className={button} disabled={busy || history.length < 10} onClick={() => void browse(page + 1)}>{tr('Next')}</button>
      </div>
    </div>}
  </section>
}
