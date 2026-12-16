import TaskPhotos from './TaskPhotos'
import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, LockKeyhole, Pencil, Plus, RefreshCw, X } from 'lucide-react'
import { tr, useLocale, locale } from '../i18n'
import { useApp } from '../context/useApp'
import { ApiError, http } from '../api/http'
import type { PhotoChange, Priority } from '../api/types'

interface Draft { title: string; description: string; priority: Priority }
interface Report extends Draft {
  photoIds?: string[]
  id: string
  createdAt: string
  status: 'todo' | 'in-progress' | 'done'
  canEdit: boolean
}
interface Portal { reports: Report[] }
const empty: Draft = { title: '', description: '', priority: 'medium' }
const field = 'mt-1.5 w-full rounded-lg border border-edge-default bg-navy-900 p-3 text-sm text-ink-primary focus:border-blue-500'
const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium motion-safe:transition-colors disabled:opacity-50'
const primary = button + ' bg-blue-600 text-white hover:bg-blue-500'
const secondary = button + ' border border-edge-default text-ink-secondary hover:bg-navy-700'

export default function ClientReports() {
  useLocale()
  const { currentOrg } = useApp()
  return currentOrg && <ClientPortal key={currentOrg.id} url={`/organizations/${currentOrg.id}/reports`} name={currentOrg.name}/>
}

function ClientPortal({ url, name }: { url: string; name: string }) {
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

  const reports = data?.reports ?? []
  const visible = reports.filter(r => filter === 'all' || filter === r.status)
  const locked = !!editing && !reports.find(r => r.id === editing)?.canEdit
  function open(report?: Report) {
    setPhotos([])
    setEditing(report?.id ?? '')
    setDraft(report ? { title: report.title, description: report.description, priority: report.priority } : empty)
    setError('')
    setNotice('')
    dialog.current?.showModal()
  }
  async function save() {
    if (busy || locked || preparing) return
    setBusy(true)
    setError('')
    try {
      if (editing) await http.put(url + '/' + editing, { ...draft, photoChanges })
      else await http.post(url, { ...draft, photoChanges })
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
      <button className={primary} onClick={() => open()}><Plus size={17}/>{tr('Report a problem')}</button>
    </header>
    <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-1">
          {['all','todo','in-progress','done'].map(key => <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}
            className="rounded-lg px-3 py-2 text-xs font-medium text-ink-secondary hover:bg-navy-700 aria-pressed:bg-blue-500/15 aria-pressed:text-ink-link">
            {tr(key === 'all' ? 'All' : key)} · {key === 'all' ? reports.length : reports.filter(r => r.status === key).length}
          </button>)}
          <button className={secondary + ' ml-auto'} aria-label={tr('Refresh')} title={tr('Refresh')} onClick={refresh}><RefreshCw size={15}/></button>
        </div>
        {notice && <p role="status" className="flex items-center gap-2 text-sm text-green-400"><CheckCircle2 size={16}/>{notice}</p>}
        {failed && <p role="alert" className="text-sm text-red-400">{tr('Operation failed')}</p>}
        {!failed && !visible.length && <div className="rounded-2xl border border-dashed border-edge-default px-5 py-12 text-center text-sm text-ink-secondary">
          {!data ? tr('Loading…') : reports.length ? tr('No records found.') : tr('Describe the problem. Your caretaker will receive it as a task.')}
        </div>}
        {visible.map(r => <details key={r.id} className="group rounded-xl border border-edge-default bg-navy-800 open:border-blue-500/50">
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-4">
            <span className="min-w-0 flex-1 basis-44 wrap-anywhere">
              <strong className="block text-sm">{r.title}</strong>
              <span className="text-xs text-ink-muted">{new Date(r.createdAt).toLocaleString(locale())} · {tr('Priority')} · {tr(r.priority)}</span>
            </span>
            <span className={'rounded-lg px-2 py-1 text-xs font-medium ' + (r.status === 'done' ? 'bg-green-500/10 text-green-400' : 'bg-blue-500/10 text-ink-link')}>{tr(r.status)}</span>
            {!!r.photoIds?.length && <span className="text-xs text-ink-muted">{tr('Photos')} · {r.photoIds.length}</span>}
            <ChevronDown size={16} className="text-ink-muted motion-safe:transition-transform group-open:rotate-180"/>
          </summary>
          <div className="space-y-4 border-t border-edge-subtle p-4 motion-safe:animate-[fadeSlideIn_180ms_ease-out]">
            <p className="text-sm whitespace-pre-wrap wrap-anywhere text-ink-secondary">{r.description}</p>
            <TaskPhotos taskId={r.id} ids={r.photoIds}/>
            {r.canEdit ? <button className={secondary} onClick={() => open(r)}><Pencil size={14}/>{tr('Edit report')}</button> :
              <p className="flex items-center gap-2 text-xs text-ink-muted"><LockKeyhole size={14}/>{tr('Editing is locked after acceptance.')}</p>}
          </div>
        </details>)}
    </div>
    <dialog ref={dialog} aria-labelledby="report-title" onCancel={e => { if (busy || preparing) e.preventDefault() }}
      className="m-auto max-h-[92dvh] w-[calc(100%-2rem)] max-w-xl rounded-2xl border border-edge-default bg-navy-800 p-5 text-ink-primary shadow-xl backdrop:bg-black/60 backdrop:backdrop-blur-sm motion-safe:animate-[modalIn_180ms_ease-out]">
      <form onSubmit={e => { e.preventDefault(); void save() }}>
        <fieldset disabled={busy || preparing} className="min-w-0 space-y-4 text-sm">
          <div className="flex items-center justify-between gap-3"><h2 id="report-title" className="text-lg font-semibold">{tr(editing ? 'Edit report' : 'Report a problem')}</h2>
            <button type="button" className={secondary} aria-label={tr('Close')} onClick={() => dialog.current?.close()}><X size={15}/></button></div>
          <label className="block">{tr('Title')}<input required maxLength={200} className={field} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })}/></label>
          <label className="block">{tr('Description')}<textarea required maxLength={100000} rows={6} className={field} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })}/></label>
          <TaskPhotos taskId={editing} ids={reports.find(r => r.id === editing)?.photoIds} changes={photoChanges}
            disabled={preparing || busy || locked} onBusy={setPreparing} onChange={setPhotos}/>
          <label className="block">{tr('Priority')}<select className={field} value={draft.priority} onChange={e => setDraft({ ...draft, priority: e.target.value as Priority })}>
            {(['low','medium','high'] as const).map(p => <option key={p} value={p}>{tr(p)}</option>)}
          </select></label>
          {(error || locked) && <p role="alert" className="text-red-400">{error || tr('This report is already being handled.')}</p>}
          <button className={primary + ' w-full'} disabled={preparing || locked || !draft.title.trim() || !draft.description.trim()}>{tr(busy ? 'Saving…' : editing ? 'Save Changes' : 'Submit report')}</button>
        </fieldset>
      </form>
    </dialog>
  </section>
}
