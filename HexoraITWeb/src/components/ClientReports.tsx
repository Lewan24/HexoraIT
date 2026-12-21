import { CommentCount, MentionField, Discussion } from './Discussion'
import { localTime } from '../lib/localTime'
import TaskPhotos from './TaskPhotos'
import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, LockKeyhole, Pencil, ClipboardList, TriangleAlert, RefreshCw, X } from 'lucide-react'
import { tr, useLocale, locale } from '../i18n'
import { useApp } from '../context/useApp'
import { ApiError, http } from '../api/http'
import type { PhotoChange, Priority, IncidentSeverity, IncidentStatus } from '../api/types'

interface Report {
  id: string
  title: string
  description: string
  photoIds?: string[]
  createdAt: string
  canEdit: boolean
}
interface TaskReport extends Report { priority: Priority; status: 'todo' | 'in-progress' | 'done' }
interface IncidentReport extends Report { severity: IncidentSeverity; status: IncidentStatus; occurredAt: string; affectedSystems: string[] }
interface Portal { reports: TaskReport[]; incidents: IncidentReport[] }
type Kind = 'tasks' | 'incidents'
type Navigation = { navigate: (view: Kind) => void }
const empty = { title: '', description: '', priority: 'medium' as Priority, severity: 'medium' as IncidentSeverity, affectedSystems: '', occurredAt: '' }
const statusLabels = { open: 'Open', investigating: 'Investigating', resolved: 'Resolved', closed: 'Closed' }
const field = 'mt-1.5 w-full rounded-lg border border-edge-default bg-navy-900 p-3 text-sm text-ink-primary focus:border-blue-500'
const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium motion-safe:transition-colors disabled:opacity-50'
const primary = button + ' bg-blue-600 text-white hover:bg-blue-500'
const secondary = button + ' border border-edge-default text-ink-secondary hover:bg-navy-700'

export default function ClientReports({ navigate }: Navigation) {
  useLocale()
  const { currentOrg } = useApp()
  return currentOrg && <ClientPortal navigate={navigate} key={currentOrg.id} url={`/organizations/${currentOrg.id}/reports`} name={currentOrg.name}/>
}

function ClientPortal({ url, name, navigate }: Navigation & { url: string; name: string }) {
  const { canRead } = useApp()
  const [expanded, setExpanded] = useState<string[]>([])
  const [kind, setKind] = useState<Kind>('tasks')
  const incident = kind === 'incidents'
  const dialog = useRef<HTMLDialogElement>(null)
  const [data, setData] = useState<Portal>()
  const [version, setVersion] = useState(0)
  const [draft, setDraft] = useState(empty)
  const [photoChanges, setPhotos] = useState<PhotoChange[]>([])
  const [preparing, setPreparing] = useState(false)
  const [editing, setEditing] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [filter, setFilter] = useState('all')
  const refresh = () => setVersion(v => v + 1)
  useEffect(() => {
    let current = true
    http.get<Portal>(url + '/portal?part=reports').then(value => {
      if (current) { setData(value); setFailed(false) }
    }).catch(() => { if (current) setFailed(true) })
    window.addEventListener('focus', refresh)
    return () => { current = false; window.removeEventListener('focus', refresh) }
  }, [url, version])

  const reports = incident ? data?.incidents ?? [] : data?.reports ?? []
  const visible = reports.filter(r => filter === 'all' || filter === r.status)
  const current = reports.find(r => r.id === editing)
  const locked = !!editing && !current?.canEdit
  function select(key: Kind) {
    setKind(key)
    setFilter('all')
    setNotice('')
  }
  function open(key: Kind, report?: TaskReport | IncidentReport) {
    select(key)
    setPhotos([])
    setEditing(report?.id ?? '')
    setDraft({ ...empty, title: report?.title ?? '', description: report?.description ?? '',
      priority: report && 'priority' in report ? report.priority : empty.priority,
      severity: report && 'severity' in report ? report.severity : empty.severity,
      affectedSystems: report && 'affectedSystems' in report ? report.affectedSystems.join(', ') : '',
      occurredAt: localTime(report && 'occurredAt' in report ? new Date(report.occurredAt) : new Date()) })
    setError('')
    setNotice('')
    dialog.current?.showModal()
  }
  async function save() {
    if (busy || locked || preparing) return
    setBusy(true)
    setError('')
    try {
      const endpoint = incident ? url + '/incidents' : url
      const { title, description, priority, severity } = draft
      const affectedSystems = draft.affectedSystems.split(',').map(s => s.trim()).filter(Boolean)
      if (incident && (affectedSystems.length > 30 || affectedSystems.some(s => s.length > 200)))
        return setError(tr('Enter up to 30 systems, 200 characters each.'))
      const occurred = current && 'occurredAt' in current && localTime(new Date(current.occurredAt)) === draft.occurredAt
        ? new Date(current.occurredAt) : new Date(draft.occurredAt)
      if (incident && !(occurred.getTime() <= Date.now())) return setError(tr('Choose a time in the past.'))
      const payload = incident ? { title, description, severity, affectedSystems, occurredAt: occurred.toISOString(), photoChanges }
        : { title, description, priority, photoChanges }
      if (editing) await http.put(endpoint + '/' + editing, payload)
      else await http.post(endpoint, payload)
      dialog.current?.close()
      setNotice(tr(editing ? 'Report updated' : 'Your report has been submitted.'))
      setFilter('all')
      refresh()
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setError(tr('This report is already being handled.'))
        refresh()
      } else setError(tr('Operation failed'))
    } finally { setBusy(false) }
  }
  return <section className="mx-auto w-full max-w-5xl space-y-5 py-3 text-ink-primary">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 wrap-anywhere">
        <p className="mb-1 text-xs text-ink-muted">{name}</p>
        <h1 className="workspace-title">{tr('My reports')}</h1>
      </div>
      <div className="flex flex-wrap gap-2">
        {canRead('tasks') && <button className={secondary} onClick={() => navigate('tasks')}>{tr('Shared tasks')}</button>}
        {canRead('incidents') && <button className={secondary} onClick={() => navigate('incidents')}>{tr('Shared incidents')}</button>}
      </div>
    </header>
    <div className="grid gap-3 sm:grid-cols-2">
      {(['tasks','incidents'] as const).map(key => {
        const urgent = key === 'incidents'
        return <button key={key} onClick={() => open(key)} className={'flex items-center gap-4 rounded-2xl border p-5 text-left transition-colors ' +
          (urgent ? 'border-orange-500/30 bg-orange-500/5 hover:bg-orange-500/15' : 'border-blue-500/30 bg-blue-500/5 hover:bg-blue-500/15')}>
          {urgent ? <TriangleAlert className="shrink-0 text-orange-400"/> : <ClipboardList className="shrink-0 text-ink-link"/>}
          <span><strong className="block text-sm">{tr(urgent ? 'Report an incident' : 'Report a task')}</strong>
            <span className="text-xs text-ink-secondary">{tr(urgent ? 'Outage, disruption or security issue' : 'Help, configuration or a planned change')}</span></span>
        </button>
      })}
    </div>
    <div className="flex flex-wrap gap-1 border-b border-edge-default">
      {(['tasks','incidents'] as const).map(key => <button key={key} aria-pressed={kind === key} onClick={() => select(key)}
        className="border-b-2 border-transparent px-4 py-3 text-sm text-ink-secondary aria-pressed:border-blue-500 aria-pressed:text-ink-link">
        {tr(key === 'tasks' ? 'Tasks' : 'Incidents')} · {(key === 'tasks' ? data?.reports : data?.incidents)?.length ?? 0}
      </button>)}
    </div>
    <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-1">
          {(incident ? ['all', ...Object.keys(statusLabels)] : ['all','todo','in-progress','done']).map(key => <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}
            className="rounded-lg px-3 py-2 text-xs font-medium text-ink-secondary hover:bg-navy-700 aria-pressed:bg-blue-500/15 aria-pressed:text-ink-link">
            {tr(key === 'all' ? 'All' : statusLabels[key as IncidentStatus] ?? key)} · {key === 'all' ? reports.length : reports.filter(r => r.status === key).length}
          </button>)}
          <button className={secondary + ' ml-auto'} aria-label={tr('Refresh')} title={tr('Refresh')} onClick={refresh}><RefreshCw size={15}/></button>
        </div>
        {notice && <p role="status" className="flex items-center gap-2 text-sm text-green-400"><CheckCircle2 size={16}/>{notice}</p>}
        {failed && <p role="alert" className="text-sm text-red-400">{tr('Operation failed')}</p>}
        {!failed && !visible.length && <div className="rounded-2xl border border-dashed border-edge-default px-5 py-12 text-center text-sm text-ink-secondary">
          {!data ? tr('Loading…') : tr('No records found.')}
        </div>}
        {visible.map(r => <details key={r.id} onToggle={e => { const opened = e.currentTarget.open; setExpanded(ids => opened ? [...ids,r.id] : ids.filter(id => id !== r.id)) }} className="group rounded-xl border border-edge-default bg-navy-800 open:border-blue-500/50">
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-4">
            <span className="min-w-0 flex-1 basis-44 wrap-anywhere">
              <strong className="block text-sm"><CommentCount resource={kind} recordId={r.id} />{r.title}</strong>
              <span className="text-xs text-ink-muted">{new Date(r.createdAt).toLocaleString(locale())} · {tr('priority' in r ? 'Priority' : 'Severity')} · {tr('priority' in r ? r.priority : r.severity)}</span>
            </span>
            <span className={'rounded-lg px-2 py-1 text-xs font-medium ' + (['done','resolved','closed'].includes(r.status) ? 'bg-green-500/10 text-green-400' : 'bg-blue-500/10 text-ink-link')}>{tr('severity' in r ? statusLabels[r.status] : r.status)}</span>
            {!!r.photoIds?.length && <span className="text-xs text-ink-muted">{tr('Photos')} · {r.photoIds.length}</span>}
            <ChevronDown size={16} className="text-ink-muted motion-safe:transition-transform group-open:rotate-180"/>
          </summary>
          <div className="space-y-4 border-t border-edge-subtle p-4 motion-safe:animate-[fadeSlideIn_180ms_ease-out]">
            <p className="text-sm whitespace-pre-wrap wrap-anywhere text-ink-secondary">{r.description}</p>
            {'occurredAt' in r && <div className="space-y-1 text-xs text-ink-secondary wrap-anywhere">
              <p>{tr('Occurred At')} · {new Date(r.occurredAt).toLocaleString(locale())}</p>
              {!!r.affectedSystems.length && <p>{tr('Affected Systems')} · {r.affectedSystems.join(', ')}</p>}
            </div>}
            <TaskPhotos resource={kind} taskId={r.id} ids={r.photoIds}/>
            {expanded.includes(r.id) && <Discussion resource={kind} recordId={r.id}/>}
            {r.canEdit ? <button className={secondary} onClick={() => open(kind, r)}><Pencil size={14}/>{tr('Edit report')}</button> :
              <p className="flex items-center gap-2 text-xs text-ink-muted"><LockKeyhole size={14}/>{tr('Your support team has taken over this report. Editing is locked.')}</p>}
          </div>
        </details>)}
    </div>
    <dialog ref={dialog} aria-labelledby="report-title" onCancel={e => { if (busy || preparing) e.preventDefault() }}
      className="m-auto max-h-[92dvh] w-[calc(100%-2rem)] max-w-xl rounded-2xl border border-edge-default bg-navy-800 p-5 text-ink-primary shadow-xl backdrop:bg-black/60 backdrop:backdrop-blur-sm motion-safe:animate-[modalIn_180ms_ease-out]">
      <form onSubmit={e => { e.preventDefault(); void save() }}>
        <fieldset disabled={busy || preparing} className="min-w-0 space-y-4 text-sm">
          <div className="flex items-center justify-between gap-3"><h2 id="report-title" className="text-lg font-semibold">{tr(editing ? 'Edit report' : incident ? 'Report an incident' : 'Report a task')}</h2>
            <button type="button" className={secondary} aria-label={tr('Close')} onClick={() => dialog.current?.close()}><X size={15}/></button></div>
          <label className="block">{tr('Title')}<input required maxLength={200} className={field} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })}/></label>
          <label className="block">{tr('Description')}<MentionField resource={kind} recordId={editing} required maxLength={100000} rows={6} className={field} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })}/></label>
          <TaskPhotos resource={kind} taskId={editing} ids={current?.photoIds} changes={photoChanges}
            disabled={preparing || busy || locked} onBusy={setPreparing} onChange={setPhotos}/>
          {incident ? <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>{tr('Severity')}<select className={field} value={draft.severity} onChange={e => setDraft({ ...draft, severity: e.target.value as IncidentSeverity })}>
                {['low','medium','high','critical'].map(p => <option key={p} value={p}>{tr(p)}</option>)}
              </select></label>
              <label>{tr('Occurred At')}<input className={field} type="datetime-local" required value={draft.occurredAt} onChange={e => setDraft({ ...draft, occurredAt: e.target.value })}/></label>
            </div>
            <label className="block">{tr('Affected Systems')}<input className={field} placeholder={tr('Database, API Gateway, Auth Service')} maxLength={6058}
              value={draft.affectedSystems} onChange={e => setDraft({ ...draft, affectedSystems: e.target.value })}/></label>
          </> : <label className="block">{tr('Priority')}<select className={field} value={draft.priority} onChange={e => setDraft({ ...draft, priority: e.target.value as Priority })}>
            {(['low','medium','high'] as const).map(p => <option key={p} value={p}>{tr(p)}</option>)}
          </select></label>}
          {(error || locked) && <p role="alert" className="text-red-400">{error || tr('This report is already being handled.')}</p>}
          <button className={primary + ' w-full'} disabled={preparing || locked || !draft.title.trim() || !draft.description.trim()}>{tr(busy ? 'Saving…' : editing ? 'Save Changes' : 'Submit report')}</button>
        </fieldset>
      </form>
    </dialog>
  </section>
}
