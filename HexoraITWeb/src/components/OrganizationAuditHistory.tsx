import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Archive, ArrowLeft, ChevronRight, ClipboardList, Download, FolderClosed, History, Link2, NotebookPen, Plus, Shield } from 'lucide-react'
import { v4 as uuid } from 'uuid'
import { locale, tr, useLocale } from '../i18n'
import { useApp } from '../context/useApp'
import { updateWorkspaceParams, useWorkspaceLocation } from '../lib/workspaceHistory'
import { organizationAuditsApi, type AuditAttachment, type AuditDetails, type AuditInput, type AuditStatus, type AuditUpdate, type OrganizationAudit } from '../api/organizationAudits'
import AuditPasswordFields from './AuditPasswordFields'
import AuditRepository from './AuditRepository'
import AuditActivityPanel from './AuditActivityPanel'
import AuditHelp from './AuditHelp'

const statuses: Record<AuditStatus, string> = {
  planned: 'Audit planned',
  'in-progress': 'Audit in progress',
  paused: 'Audit paused',
  completed: 'Audit completed',
  archived: 'Audit archived',
  cancelled: 'Audit cancelled',
}
const button = 'inline-flex items-center justify-center gap-2 rounded-lg border border-edge-default px-3 py-2 text-sm text-ink-primary hover:bg-navy-700 disabled:opacity-50'
const input = 'mt-1 block w-full rounded-lg border border-edge-default bg-navy-900 px-3 py-2 text-sm text-ink-primary'
const card = 'rounded-xl border border-edge-subtle bg-navy-800 p-4 sm:p-6'
const primary = button + ' bg-blue-600 font-medium text-white hover:bg-blue-500'
const statusColor: Record<AuditStatus, string> = {
  planned: 'bg-navy-700 text-ink-primary',
  'in-progress': 'bg-blue-500/15 text-ink-link',
  paused: 'border border-edge-default text-ink-primary',
  completed: 'bg-navy-700 text-ink-primary',
  archived: 'border border-edge-default text-ink-muted',
  cancelled: 'border border-edge-default text-ink-muted',
}
const statusBadge = (status: AuditStatus) => <span className={'inline-flex rounded-full px-3 py-1 text-xs font-medium ' + statusColor[status]}>{tr(statuses[status])}</span>
const errorMessage = (error: unknown) => error instanceof Error ? error.message : tr('Request failed')

export default function OrganizationAuditHistory({ onStudio }: { onStudio: () => void }) {
  const { currentOrg, canWrite } = useApp()
  if (!currentOrg) return null
  return <AuditHistory key={currentOrg.id} orgId={currentOrg.id} orgName={currentOrg.name} writable={canWrite('audit-history')} onStudio={onStudio} />
}

function AuditHistory({ orgId, orgName, writable, onStudio }: { orgId: string; orgName: string; writable: boolean; onStudio: () => void }) {
  useLocale()
  const { searchParams } = useWorkspaceLocation()
  const archived = searchParams.get('archive') === '1'
  const parsedPage = Number(searchParams.get('page'))
  const page = Number.isSafeInteger(parsedPage) && parsedPage >= 1 && parsedPage <= 10000 ? parsedPage : 1
  const [revision, setRevision] = useState(0)
  const selected = searchParams.get('audit')
  const [creating, setCreating] = useState(false)
  const [result, setResult] = useState<{ page: number; archived: boolean; revision: number; items?: OrganizationAudit[]; more?: boolean; repositoryAvailable?: boolean; error?: string }>()
  useEffect(() => {
    let active = true
    organizationAuditsApi.list(orgId, page, archived).then(data => {
      if (active) setResult({ ...data, page, archived, revision })
    }).catch(error => {
      if (active) setResult({ page, archived, revision, error: errorMessage(error) })
    })
    return () => { active = false }
  }, [orgId, page, archived, revision])

  if (selected) return <AuditWorkspace key={selected} orgId={orgId} auditId={selected}
    onChanged={() => setRevision(value => value + 1)}
    onBack={() => updateWorkspaceParams({ audit: null })} />

  const current = result?.page === page && result.archived === archived && (result.revision === revision || result.items) ? result : undefined
  return <div className="space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <History size={24} className="text-blue-400" />
        <div><h1 className="workspace-title text-ink-primary">{tr(archived ? 'Audit archive' : 'Audit history')}</h1><p className="text-sm text-ink-muted">{orgName}</p></div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={button} onClick={onStudio}>{tr('Conduct an audit')}</button>
        <button className={button} disabled={creating} onClick={() => {
          updateWorkspaceParams({ archive: archived ? null : '1', page: null, audit: null })
        }}><Archive size={16} />{tr(archived ? 'Back to audit history' : 'Show archived audits')}</button>
        {writable && !archived && <button className={primary} onClick={() => setCreating(true)} disabled={creating || !current?.items}><Plus size={16} />{tr('Add audit')}</button>}
      </div>
    </header>

    {creating && writable && <AuditDetailsForm orgId={orgId} lifecycle={false} setupRepository={current?.repositoryAvailable} onCancel={() => setCreating(false)} onSaved={audit => {
      setCreating(false)
      setRevision(value => value + 1)
      updateWorkspaceParams({ page: null, audit: audit.id })
    }} />}
    {current?.error && <p role="alert" className="text-sm text-red-400">{current.error} <button className={button} onClick={() => setRevision(value => value + 1)}>{tr('Retry')}</button></p>}
    {!current && <p role="status" className="text-sm text-ink-muted">{tr('loading...')}</p>}
    {current?.items?.length === 0 && <p className={`${card} text-sm text-ink-muted`}>{tr(archived ? 'No archived audits.' : 'No active audits in this organization.')}</p>}
    <ul className="grid gap-4 xl:grid-cols-2">
      {current?.items?.map(audit => <li key={audit.id}>
        <button className={`${card} grid h-full w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-start hover:border-blue-500/50`}
          onClick={() => updateWorkspaceParams({ audit: audit.id })}>
          <span className="min-w-0 space-y-2">
            <span className="block break-words text-base font-semibold text-ink-primary">{audit.title}</span>
            {(audit.number || audit.auditedOrganization) && <span className="block break-words text-sm text-ink-muted">{[audit.number, audit.auditedOrganization].filter(Boolean).join(" · ")}</span>}
            <span className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-muted">
              {statusBadge(audit.status)}
              <time dateTime={audit.auditDate}>{new Date(`${audit.auditDate}T00:00:00`).toLocaleDateString(locale())}</time>
            </span>
          </span>
          <ChevronRight className="text-ink-muted" size={18} aria-hidden="true" />
        </button>

      </li>)}
    </ul>
    {current && <Pager page={page} more={current.more} change={value =>
      updateWorkspaceParams({ audit: null, page: value > 1 ? String(value) : null })} />}
  </div>
}

function Pager({ page, more, change }: { page: number; more?: boolean; change: (page: number) => void }) {
  if (page === 1 && !more) return null
  return <div className="flex gap-2">
    <button className={button} disabled={page === 1} onClick={() => change(page - 1)}>{tr('Previous')}</button>
    <button className={button} disabled={!more} onClick={() => change(page + 1)}>{tr('Next')}</button>
  </div>
}

function AuditTimeline({ orgId, audit, writable, onSaved, filesOnly = false }: { orgId: string; audit: AuditDetails; writable: boolean; onSaved: () => void; filesOnly?: boolean }) {
  const [page, setPage] = useState(1)
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<{ page: number; retry: number; items?: AuditUpdate[]; more?: boolean; error?: string }>()
  const [editing, setEditing] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  const [downloading, setDownloading] = useState<string>()
  useEffect(() => {
    let active = true
    organizationAuditsApi.updates(orgId, audit.id, page).then(data => {
      if (active) setResult({ ...data, page, retry })
    }).catch(error => {
      if (active) setResult({ page, retry, error: errorMessage(error) })
    })
    return () => { active = false }
  }, [orgId, audit.id, page, retry])

  const download = async (attachment: AuditAttachment) => {
    setDownloadError('')
    setDownloading(attachment.id)
    try {
      const blob = await organizationAuditsApi.download(orgId, audit.id, attachment.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = attachment.fileName
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (error) { setDownloadError(errorMessage(error)) }
    finally { setDownloading(undefined) }
  }

  const current = result?.page === page && result.retry === retry ? result : undefined
  const items = (current?.items ?? []).filter(update => !filesOnly || update.attachments.length > 0)
  return <section aria-label={tr(filesOnly ? 'Historical attachments' : 'Audit updates')} className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      {!filesOnly && <div className="flex items-center gap-1"><h2 className="text-lg font-semibold text-ink-primary">{tr('Audit updates')}</h2>
        <AuditHelp label="Audit updates" hint="Record findings, decisions, or the next step for your team." /></div>}
      {!filesOnly && writable && !editing && <button className={primary} onClick={() => setEditing(true)}><Plus size={16} />{tr('Add update')}</button>}
    </div>
    {!filesOnly && writable && editing && <AuditNoteForm orgId={orgId} audit={audit} onCancel={() => setEditing(false)} onSaved={() => {
      setEditing(false)
      setPage(1)
      setRetry(value => value + 1)
      onSaved()
    }} />}
    {!current && <p role="status" className="text-sm text-ink-muted">{tr('loading...')}</p>}
    {current?.error && <p role="alert" className="text-sm text-red-400">{current.error} <button className={button} onClick={() => setRetry(value => value + 1)}>{tr('Retry')}</button></p>}
    {downloadError && <p role="alert" className="text-sm text-red-400">{downloadError}</p>}
    <ol className="space-y-4">
      {items.map(update => <li key={update.id} className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {statusBadge(update.status)}
          <p className="text-sm text-ink-muted">{update.author} · <time dateTime={update.createdAt}>{new Date(update.createdAt).toLocaleString(locale())}</time></p>
        </div>
        {!filesOnly && update.note && <p className="mt-4 max-w-[75ch] whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-primary">{update.note}</p>}
        {update.attachments.length > 0 && <ul className="mt-4 flex flex-wrap gap-2">
          {update.attachments.map(file => <li className="min-w-0" key={file.id}><button className={button} disabled={!!downloading} onClick={() => void download(file)}><Download size={15} className="shrink-0" /><span className="break-all">{file.fileName}</span></button></li>)}
        </ul>}
      </li>)}
    </ol>
    {current?.items && items.length === 0 && <p className="text-sm text-ink-muted">{tr(filesOnly ? 'No historical attachments on this page.' : 'No audit updates.')}</p>}
    {current && <Pager page={page} more={current.more} change={setPage} />}
  </section>
}

const closeStatuses: AuditStatus[] = ['completed', 'archived', 'cancelled']
const auditTextFields = [
  ['title', 'Audit title', 160],
  ['number', 'Audit number', 100],
  ['auditedOrganization', 'Audited organization', 200],
  ['auditType', 'Audit type', 100],
  ['responsiblePerson', 'Responsible person', 200],
] as const
const auditDates = [
  ['auditDate', 'Audit date'],
  ['startedOn', 'Audit start date'],
  ['plannedCompletionOn', 'Planned completion'],
  ['completedOn', 'Actual completion'],
] as const
const auditDescriptions = [['scope', 'Scope'], ['description', 'Description'], ['notes', 'Notes']] as const
const sections = [
  ['overview', 'Overview', ClipboardList, 'Audit details, scope, people, and dates.'],
  ['updates', 'Audit updates', NotebookPen, 'Notes and status changes recorded by your team.'],
  ['files', 'Files and documentation', FolderClosed, 'Manage evidence and encrypted audit files.'],
  ['sharing', 'Public sharing', Link2, 'Set up recipient links and review their usage.'],
  ['activity', 'Activity history', History, 'Review recorded operations and verify the event chain.'],
  ['security', 'Security settings', Shield, 'Manage the audit password and the repository session.'],
] as const
const auditExamples = {
  title: 'e.g. Annual infrastructure audit',
  number: 'e.g. AUD-2026-014',
  auditedOrganization: 'e.g. Northwind IT',
  auditType: 'e.g. Internal security review',
  responsiblePerson: 'e.g. Anna Kowalska',
  scope: 'e.g. Identity management and production backups.',
  description: 'e.g. Review administrative access and restore procedures.',
  notes: 'e.g. Confirm the restore test with the infrastructure team.',
}

function AuditWorkspace({ orgId, auditId, onBack, onChanged }: {
  orgId: string; auditId: string; onBack: () => void; onChanged: () => void
}) {
  const { canRead, canWrite } = useApp()
  const [section, setSection] = useState<(typeof sections)[number][0]>('overview')
  const [audit, setAudit] = useState<AuditDetails>()
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let current = true
    organizationAuditsApi.details(orgId, auditId).then(value => {
      if (current) { setAudit(value); setError('') }
    }).catch(failure => { if (current) { setAudit(undefined); setError(errorMessage(failure)) } })
    return () => { current = false }
  }, [orgId, auditId, reload])

  const lifecycle = canWrite('audit-lifecycle', auditId)
  const writable = !!audit && canWrite('audit-history', auditId) && (!closeStatuses.includes(audit.status) || lifecycle)
  return <section className="space-y-6">
    <button type="button" className={button} onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />{tr('Back to audit history')}</button>
    {error && <p role="alert" className="text-sm text-red-400">{error} <button type="button" className={button} onClick={() => setReload(count => count + 1)}>{tr('Retry')}</button></p>}
    {!audit && !error && <p role="status" className="text-sm text-ink-muted">{tr('loading...')}</p>}
    {audit && <>
      <header className={card + ' flex flex-wrap items-start justify-between gap-4'}>
        <div>
          <h1 className="workspace-title break-words text-ink-primary">{audit.title}</h1>
          {(audit.number || audit.auditedOrganization) && <p className="mt-2 break-words text-sm text-ink-muted">{[audit.number, audit.auditedOrganization].filter(Boolean).join(' · ')}</p>}
        </div>
        {statusBadge(audit.status)}
      </header>
      <nav aria-label={tr('Audit workspace')} className="flex flex-wrap gap-2 border-b border-edge-subtle pb-3">
        {sections
          .filter(([id]) => id !== 'activity' || canRead('audit-activity', auditId))
          .filter(([id]) => id !== 'security' || (canRead('audit-files', auditId) && canWrite('audit-security', auditId)))
          .filter(([id]) => id !== 'sharing' || (canRead('audit-files', auditId) && canRead('audit-sharing', auditId))).map(([id, label, Icon, hint]) =>
          <button type="button" key={id} aria-current={section === id ? 'page' : undefined}
            className={button + (section === id ? ' border-blue-500 bg-blue-500/15 font-semibold' : '')}
            title={tr(hint)} disabled={editing} onClick={() => { setSection(id); setSaved(false) }}>
            <Icon size={16} aria-hidden="true" />{tr(label)}</button>)}
      </nav>
      {saved && <p role="status" className="text-sm text-ink-secondary">{tr('Audit saved.')}</p>}
      {section === 'overview' && (editing && writable
        ? <AuditDetailsForm orgId={orgId} audit={audit} lifecycle={lifecycle} onCancel={() => setEditing(false)} onSaved={value => {
          setAudit(value)
          setEditing(false)
          setSaved(true)
          onChanged()
        }} />
        : <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{tr('Overview')}</h2>
            {writable && <button type="button" className={button} onClick={() => { setSaved(false); setEditing(true) }}>{tr('Edit')}</button>}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
          <section className={card}>
            <h3 className="mb-5 font-semibold">{tr('Audit details')}</h3>
            <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
              {auditTextFields.slice(1).map(([key, label]) => <AuditField key={key} label={label}>{audit[key] || '—'}</AuditField>)}
            </dl>
          </section>
          <section className={card}>
            <h3 className="mb-5 font-semibold">{tr('Audit dates')}</h3>
            <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
            {auditDates.map(([key, label]) => audit[key] && <AuditField key={key} label={label}>
              <time dateTime={audit[key]!}>{new Date(audit[key] + 'T00:00:00').toLocaleDateString(locale())}</time>
            </AuditField>)}
            {audit.createdAt && <AuditField label="Created"><time dateTime={audit.createdAt}>{new Date(audit.createdAt).toLocaleString(locale())}</time></AuditField>}
            {audit.updatedAt && <AuditField label="Updated"><time dateTime={audit.updatedAt}>{new Date(audit.updatedAt).toLocaleString(locale())}</time></AuditField>}
            </dl>
          </section>
          </div>
          {auditDescriptions.some(([key]) => audit[key]) && <section className={card}>
            <dl className="space-y-6">{auditDescriptions.map(([key, label]) => audit[key] && <AuditField key={key} label={label}>{audit[key]}</AuditField>)}</dl>
          </section>}
        </div>)}
      {canRead('audit-files', auditId) && <AuditRepository org={orgId} audit={auditId}
        mode={section === 'files' || section === 'security' || section === 'sharing' ? section : 'hidden'}
        canDownload={canRead('audit-download', auditId)} canExport={canWrite('audit-export', auditId)}
        canChangePassword={canWrite('audit-security', auditId) && (!closeStatuses.includes(audit.status) || lifecycle)}
        canShare={canWrite('audit-sharing', auditId)} canReadBlocks={canRead('audit-blocks', auditId)} canWriteBlocks={canWrite('audit-blocks', auditId)}
        canReadStatistics={canRead('audit-statistics', auditId)}
        writable={canWrite('audit-files', auditId) && (!closeStatuses.includes(audit.status) || lifecycle)} />}
      {section === 'activity' && canRead('audit-activity', auditId) && <AuditActivityPanel org={orgId} audit={auditId} />}
      {section === 'updates' && <AuditTimeline orgId={orgId} audit={audit} writable={writable}
        onSaved={() => { setReload(count => count + 1); onChanged() }} />}
      {section === 'files' && <details className={card}>
        <summary className="cursor-pointer font-medium">{tr('Historical attachments')}</summary>
        <div className="mt-5"><AuditTimeline orgId={orgId} audit={audit} filesOnly writable={false} onSaved={onChanged} /></div>
      </details>}
    </>}
  </section>
}

function AuditField({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0">
    <dt className="text-xs text-ink-muted">{tr(label)}</dt>
    <dd className="mt-1.5 max-w-[75ch] whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-primary">{children}</dd>
  </div>
}

function AuditDetailsForm({ orgId, audit, lifecycle, setupRepository, onSaved, onCancel }: {
  orgId: string; audit?: AuditDetails; lifecycle: boolean; setupRepository?: boolean
  onSaved: (audit: AuditDetails) => void; onCancel: () => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const id = useRef(audit?.id ?? uuid())
  const pending = useRef(false)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending.current) return
    const form = new FormData(event.currentTarget)
    const field = (name: string) => String(form.get(name) ?? '').trim()
    const inputData: AuditInput = {
      title: field('title'), auditDate: field('auditDate'), status: field('status') as AuditStatus,
      number: field('number'), auditedOrganization: field('auditedOrganization'), auditType: field('auditType'),
      scope: field('scope'), description: field('description'), responsiblePerson: field('responsiblePerson'),
      notes: field('notes'), startedOn: field('startedOn') || null, plannedCompletionOn: field('plannedCompletionOn') || null,
      completedOn: field('completedOn') || null, revision: audit?.revision,
      ...(setupRepository && {
        auditPassword: String(form.get('auditPassword') ?? ''),
        passwordConfirmation: String(form.get('passwordConfirmation') ?? ''),
        understandsPasswordLoss: form.has('understandsPasswordLoss'),
      }),
    }
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const result = audit ? await organizationAuditsApi.update(orgId, id.current, inputData)
        : await organizationAuditsApi.create(orgId, id.current, inputData)
      onSaved(result)
    } catch (failure) { setError(errorMessage(failure)) }
    finally { pending.current = false; setBusy(false) }
  }
  return <form className={card} onSubmit={event => void submit(event)} aria-busy={busy}>
    <fieldset disabled={busy} className="space-y-4">
      <legend className="mb-3 font-semibold">{tr(audit ? 'Edit audit' : 'Add audit')}</legend>
      <div className="grid gap-5 md:grid-cols-2">
        {auditTextFields.map(([key, label, size]) => <label key={key} className="text-sm text-ink-muted">{tr(label)}
          <input className={input} name={key} defaultValue={audit?.[key]} placeholder={tr(auditExamples[key])} maxLength={size} required={key === 'title'} />
        </label>)}
        <label className="text-sm text-ink-muted">{tr('Status')}
          <select className={input} name="status" defaultValue={audit?.status ?? 'planned'}>
            {Object.entries(statuses).filter(([status]) => lifecycle || !closeStatuses.includes(status as AuditStatus)).map(([key, value]) =>
              <option key={key} value={key}>{tr(value)}</option>)}
          </select>
        </label>
        {auditDates.map(([key, label]) => <label key={key} className="text-sm text-ink-muted">{tr(label)}
          <input className={input} name={key} type="date" defaultValue={audit?.[key] ?? undefined} required={key === 'auditDate'} />
        </label>)}
      </div>
      {auditDescriptions.map(([key, label]) => <label key={key} className="block text-sm text-ink-muted">{tr(label)}
        <textarea className={input} name={key} defaultValue={audit?.[key]} placeholder={tr(auditExamples[key])} maxLength={4000} rows={3} />
      </label>)}
      {setupRepository && <AuditPasswordFields setup disabled={busy} />}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button className={button} type="button" onClick={onCancel}>{tr('Cancel')}</button>
        <button className={button + ' bg-blue-600 text-white'} type="submit">{tr(busy ? 'Saving…' : 'Save')}</button>
      </div>
    </fieldset>
  </form>
}

function AuditNoteForm({ orgId, audit, onSaved, onCancel }: {
  orgId: string; audit: AuditDetails; onSaved: () => void; onCancel: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const updateId = useRef(uuid())
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    data.set('status', audit.status)
    data.set('revision', audit.revision)
    setBusy(true)
    setError('')
    try { await organizationAuditsApi.append(orgId, audit.id, updateId.current, data); onSaved() }
    catch (failure) { setError(errorMessage(failure)) }
    finally { setBusy(false) }
  }
  return <form onSubmit={event => void submit(event)} className={card}>
    <fieldset disabled={busy} className="space-y-3">
      <legend className="mb-3 font-semibold">{tr('Add update')}</legend>
      <label className="block text-sm text-ink-muted">{tr('Notes')}<textarea className={input} name="note" placeholder={tr(auditExamples.notes)} maxLength={4000} rows={4} required /></label>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button className={button} type="button" onClick={onCancel}>{tr('Cancel')}</button>
        <button className={button + ' bg-blue-600 text-white'} type="submit">{tr(busy ? 'Saving…' : 'Save')}</button>
      </div>
    </fieldset>
  </form>
}
