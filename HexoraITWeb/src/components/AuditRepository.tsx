import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronRight, Clock, Copy, Download, Eye, FileArchive, FileText, Folder, FolderPlus, History, KeyRound, Lock, Pencil, ShieldCheck, Trash2, Unlock, Upload } from 'lucide-react'
import { auditRepositoryApi as api, type AuditMaterial, type AuditMaterialInput, type RepositorySession, type RepositoryState } from '../api/auditRepository'
import { ApiError } from '../api/errors'
import { locale, tr, useLocale } from '../i18n'
import AuditPasswordFields from './AuditPasswordFields'
import { AuditChangePassword, AuditDownload, AuditImport, AuditPreview, AuditVersions } from './AuditTransfers'
import AuditSharingAdmin from './AuditSharingAdmin'
import AuditHelp from './AuditHelp'
import { AuditActions, AuditDialog } from './AuditOverlays'

const action = 'inline-flex min-h-11 items-center gap-2 rounded-xl border border-edge-default px-3 py-2 text-sm text-ink-primary hover:bg-navy-700 disabled:opacity-50'
const field = 'rounded-lg border border-edge-default bg-navy-900 px-3 py-2 text-sm text-ink-primary'
const panel = 'space-y-5 rounded-2xl border border-edge-subtle bg-navy-800 p-4 sm:p-6'
const kinds = [
  ['evidence', 'Evidence'], ['technical', 'Technical documentation'], ['screenshot', 'Screenshots'],
  ['report', 'Reports and protocols'], ['auditee', 'Auditee documents'], ['authorization', 'Authorizations'],
  ['configuration', 'Configuration exports'], ['scan', 'Scan and test results'], ['other', 'Other'],
] as const
const errorMessage = (error: unknown) => error instanceof Error ? error.message : tr('Request failed')
const configurationMessages: Record<NonNullable<RepositoryState['configurationIssue']>, string> = {
  'redis-missing': 'Redis configuration is missing from the API container.',
  'redis-invalid': 'The API Redis connection string is invalid.',
  'session-key-missing': 'The audit session key is missing from the API container.',
  'session-key-invalid': 'The audit session key must contain 32 bytes encoded as Base64.',
}

interface RepositoryProps {
  org: string
  audit: string
  writable: boolean
  mode: 'files' | 'security' | 'sharing' | 'hidden'
  canDownload: boolean
  canExport: boolean
  canChangePassword: boolean
  canShare: boolean
  canReadBlocks: boolean
  canWriteBlocks: boolean
  canReadStatistics: boolean
}

export default function AuditRepository({ org, audit, writable, mode, canDownload, canExport, canChangePassword,
  canShare, canReadBlocks, canWriteBlocks, canReadStatistics }: RepositoryProps) {
  useLocale()
  const [state, setState] = useState<RepositoryState>()
  const [session, setSession] = useState<RepositorySession>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  const [retry, setRetry] = useState(0)
  const [passwordDialog, setPasswordDialog] = useState(false)
  const idleWindow = useRef(0)
  const visible = mode !== 'hidden'

  useEffect(() => {
    if (!visible) return
    let alive = true
    api.state(org, audit).then(value => { if (alive) setState(value) })
      .catch(failure => { if (alive) setError(errorMessage(failure)) })
    return () => { alive = false }
  }, [org, audit, retry, visible])

  const reset = useCallback((message = '') => { setSession(undefined); setError(message); setPasswordDialog(false) }, [])
  const onFailure = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && [401, 403, 423].includes(failure.status)) reset(tr('The audit repository is locked.'))
    else setError(errorMessage(failure))
  }, [reset])
  const active = useCallback(() => setSession(previous => previous && ({
    ...previous, expiresAt: new Date(Math.min(Date.now() + idleWindow.current, Date.parse(previous.absoluteExpiry))).toISOString(),
  })), [])

  useEffect(() => {
    if (!session) return
    const id = window.setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= Date.parse(session.expiresAt)) reset(tr('The audit session has expired.'))
    }, 1000)
    return () => window.clearInterval(id)
  }, [session, reset])

  const unlock = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    const password = String(data.get('auditPassword') ?? '')
    const setup = !state?.initialized
    setBusy(true)
    setError('')
    try {
      if (setup) {
        await api.initialize(org, audit, { password, confirmation: String(data.get('passwordConfirmation') ?? ''),
          understandsLoss: data.has('understandsPasswordLoss') })
        setState(previous => previous && { ...previous, initialized: true })
      }
      const result = await api.unlock(org, audit, { password })
      idleWindow.current = Math.max(1000, Date.parse(result.expiresAt) - Date.now())
      setNow(Date.now())
      setSession(result)
    } catch (failure) { onFailure(failure) }
    finally { form.reset(); setBusy(false) }
  }
  const lock = async () => {
    if (!session) return
    setBusy(true)
    try { await api.lock(org, audit, session.token); reset() }
    catch (failure) { onFailure(failure) }
    finally { setBusy(false) }
  }
  const extend = async () => {
    if (!session || busy) return
    setBusy(true)
    setError('')
    try { setSession(await api.extend(org, audit, session.token)); setNow(Date.now()) }
    catch (failure) { onFailure(failure) }
    finally { setBusy(false) }
  }
  const seconds = session ? Math.max(0, Math.ceil((Date.parse(session.expiresAt) - now) / 1000)) : 0
  return <section hidden={mode === 'hidden'} className={panel} aria-label={tr('Audit repository')}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        <h2 className="inline-flex items-center gap-2 text-lg font-semibold">{session ? <Unlock size={17} aria-hidden="true" /> : <Lock size={17} aria-hidden="true" />}{tr('Audit repository')}</h2>
        <AuditHelp label="Audit repository" hint="Use the audit password to unlock files. This password is separate from your account password." />
      </div>
      {session && <div className="flex flex-wrap items-center gap-2">
        <time className="inline-flex items-center gap-2 rounded-full bg-navy-700 px-3 py-1 text-sm tabular-nums text-ink-primary" aria-label={tr('Time remaining')}><Clock size={15} aria-hidden="true" />{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</time>
        <AuditActions context={tr('Audit repository')} items={[
          { label: 'Extend session', icon: Clock, disabled: busy, run: () => void extend() },
          { label: 'Lock repository', icon: Lock, disabled: busy, run: () => void lock() },
        ]} />
      </div>}
    </header>
    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    {!state && (error ? <button type="button" className={action} onClick={() => { setError(''); setRetry(value => value + 1) }}>{tr('Retry')}</button>
      : <p role="status" className="text-sm text-ink-muted">{tr('Loading…')}</p>)}
    {state && !state.available && <div className="space-y-2" role="status">
      <p className="text-sm text-ink-muted">{tr(
        state.availability === 'demo' ? 'Encrypted audit files require a connection to the HexoraIT API.'
          : state.availability === 'session-store-unavailable' ? 'The API cannot connect to the audit session store. Check Redis and try again.'
            : state.configurationIssue && configurationMessages[state.configurationIssue]
              || 'Ask the administrator to configure Redis and the audit session key for this instance.',
      )}</p>
      {state.availability !== 'demo' && <button type="button" className={action}
        onClick={() => { setError(''); setState(undefined); setRetry(value => value + 1) }}>{tr('Retry')}</button>}
    </div>}
    {state?.available && !session && (state.initialized || writable
      ? <form onSubmit={event => void unlock(event)} className="max-w-lg space-y-4 rounded-2xl bg-navy-900/70 p-4 sm:p-5" aria-busy={busy}>
        <AuditPasswordFields key={String(state.initialized)} setup={!state.initialized} disabled={busy} />
        <button type="submit" className={action + ' bg-blue-600 text-white hover:bg-blue-500'} disabled={busy}>{tr(state.initialized ? 'Unlock repository' : 'Set up repository')}</button>
      </form>
      : <p className="text-sm text-ink-muted">{tr('An authorized editor must set up this repository.')}</p>)}
    {session && mode === 'files' && <Materials org={org} audit={audit} token={session.token} writable={writable}
      canDownload={canDownload} canExport={canExport} allowPlainZip={state?.allowPlainZip === true}
      onActivity={active} onError={onFailure} clearError={() => setError('')} />}
    {session && mode === 'security' && canChangePassword && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-navy-900/70 p-4">
      <div className="flex items-center gap-2 font-medium"><KeyRound size={18} aria-hidden="true" />{tr('Audit password')}</div>
      <button className={action} type="button" onClick={() => setPasswordDialog(true)}>{tr('Change audit password')}</button>
      {passwordDialog && <AuditDialog size="compact" title={tr('Change audit password')} close={() => setPasswordDialog(false)}>
        {error && <p role="alert" className="mb-3 text-sm text-red-400">{error}</p>}
        <AuditChangePassword org={org} audit={audit} token={session.token}
          failed={onFailure} succeeded={() => reset(tr('Audit password changed. Unlock the repository again.'))} />
      </AuditDialog>}
    </div>}
    {mode === 'sharing' && <AuditSharingAdmin org={org} audit={audit} token={session?.token} writable={canShare}
      canReadBlocks={canReadBlocks} canWriteBlocks={canWriteBlocks} canReadStatistics={canReadStatistics} onSessionError={onFailure} />}
  </section>
}

function Materials({ org, audit, token, writable, canDownload, canExport, allowPlainZip, onActivity, onError, clearError }: {
  org: string; audit: string; token: string; writable: boolean
  canDownload: boolean; canExport: boolean; allowPlainZip: boolean
  onActivity: () => void; onError: (failure: unknown) => void; clearError: () => void
}) {
  const [items, setItems] = useState<AuditMaterial[]>()
  const [trail, setTrail] = useState<AuditMaterial[]>([])
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('name')
  const [kind, setKind] = useState('other')
  const [refresh, setRefresh] = useState(0)
  const [operation, setOperation] = useState<{ type: 'folder' | 'change' | 'copy'; item?: AuditMaterial; folders: AuditMaterial[] }>()
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [busy, setBusy] = useState(false)
  const [operationError, setOperationError] = useState('')
  const [remove, setRemove] = useState<AuditMaterial>()
  const [verified, setVerified] = useState<{ valid: boolean; sha256: string; name: string }>()
  const [selection, setSelection] = useState<string[]>([])
  const [transfer, setTransfer] = useState<
    { type: 'preview' | 'download' | 'versions'; item: AuditMaterial } | { type: 'zip'; ids: string[] } | { type: 'import' }
  >()
  const upload = useRef<AbortController | null>(null)
  const parent = trail.at(-1)?.id ?? null

  useEffect(() => {
    const controller = new AbortController()
    api.list(org, audit, token, parent, search, sort, controller.signal).then(result => {
      if (!controller.signal.aborted) { setItems(result); onActivity() }
    }).catch(error => { if (!controller.signal.aborted) onError(error) })
    return () => controller.abort()
  }, [org, audit, token, parent, search, sort, refresh, onActivity, onError])
  useEffect(() => () => upload.current?.abort(), [])

  const reload = () => setRefresh(previous => previous + 1)
  const run = async (action: () => Promise<void>, inDialog = false) => {
    if (busy || upload.current) return
    setBusy(true)
    clearError()
    setOperationError('')
    try { await action(); onActivity() }
    catch (failure) {
      if (inDialog) setOperationError(errorMessage(failure))
      onError(failure)
    }
    finally { setBusy(false) }
  }

  const importFiles = async (files: File[]) => {
    if (!files.length || busy || upload.current) return
    clearError()
    const controller = new AbortController()
    upload.current = controller
    setProgress({ done: 0, total: files.length })
    try {
      for (const [index, file] of files.entries()) {
        if (controller.signal.aborted) break
        const data = { parentId: parent, name: file.name, kind }
        try { await api.upload(org, audit, token, file, data, controller.signal) }
        catch (failure) {
          const details = failure instanceof ApiError && failure.status === 409
            ? failure.details as { currentVersion?: string } | undefined : undefined
          if (!details?.currentVersion) throw failure
          if (window.confirm(tr('Create a new version of “{{name}}”?', { name: file.name })))
            await api.upload(org, audit, token, file, { ...data, expectedVersion: details.currentVersion }, controller.signal)
        }
        setProgress({ done: index + 1, total: files.length })
        onActivity()
      }
    } catch (failure) { if (!controller.signal.aborted) onError(failure) }
    finally { upload.current = null; setProgress(undefined); reload() }
  }

  const openFolder = (item: AuditMaterial) => {
    setItems(undefined)
    setTrail(t => search ? [item] : [...t, item])
    setSearch('')
    setQuery('')
  }
  const begin = (type: 'change' | 'copy', item: AuditMaterial) => void run(async () => {
    const folders = await api.folders(org, audit, token)
    setOperation({ type, item, folders })
  })
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!operation) return
    const form = new FormData(event.currentTarget)
    const value: AuditMaterialInput = {
      name: String(form.get('name') ?? ''), description: String(form.get('description') ?? ''),
      kind: String(form.get('kind') ?? 'other'), parentId: String(form.get('parentId') ?? parent ?? '') || null,
    }
    void run(async () => {
      if (operation.type === 'folder') await api.folder(org, audit, token, value)
      else if (operation.type === 'copy') await api.copy(org, audit, token, operation.item!.id, value)
      else await api.update(org, audit, token, operation.item!.id, value)
      setOperation(undefined)
      reload()
    }, true)
  }
  const operationTitle = tr(operation?.type === 'folder' ? 'New folder' : operation?.type === 'copy' ? 'Copy material' : 'Edit material')
  const fileActions = (item: AuditMaterial) => [
    ...(item.isFolder ? [{ label: 'Open folder', icon: Folder, run: () => openFolder(item) }] : [
      { label: 'Preview', icon: Eye, run: () => setTransfer({ type: 'preview', item }) },
      ...(canDownload ? [{ label: 'Download', icon: Download, run: () => setTransfer({ type: 'download', item }) }] : []),
      ...(item.version && item.version > 1 ? [{ label: 'File versions', icon: History, run: () => setTransfer({ type: 'versions', item }) }] : []),
      { label: 'Verify integrity', icon: ShieldCheck, disabled: busy || !!progress,
        run: () => void run(async () => setVerified({ ...await api.verify(org, audit, token, item.id), name: item.name })) },
    ]),
    ...(writable ? [
      { label: 'Edit', icon: Pencil, disabled: busy || !!progress, run: () => begin('change', item) },
      { label: 'Copy', icon: Copy, disabled: busy || !!progress, run: () => begin('copy', item) },
      { label: 'Delete', icon: Trash2, danger: true, disabled: busy || !!progress, run: () => { setOperationError(''); setRemove(item) } },
    ] : []),
  ]
  return <div className="space-y-5"
    onDragOver={event => { if (writable && event.dataTransfer.types.includes('Files')) event.preventDefault() }}
    onDrop={event => { if (writable) { event.preventDefault(); void importFiles([...event.dataTransfer.files]) } }}>
    <nav aria-label={tr('Folder path')} className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
      <button type="button" className="min-h-11 rounded-lg px-2 text-ink-link hover:bg-navy-700" onClick={() => { setTrail([]); setSearch(''); setQuery('') }}>{tr('Repository root')}</button>
      {trail.map((folder, index) => <button key={folder.id} type="button" className="inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg px-1 text-start hover:bg-navy-700"
        aria-current={index === trail.length - 1 ? 'page' : undefined}
        onClick={() => { setTrail(trail.slice(0, index + 1)); setSearch(''); setQuery('') }}><ChevronRight size={14} className="shrink-0" aria-hidden="true" /><span className="break-all">{folder.name}</span></button>)}
    </nav>
    <div className="flex flex-wrap gap-3 rounded-lg bg-navy-900/60 p-3 sm:p-4">
      <form className="flex min-w-0 flex-[1_1_16rem] flex-wrap gap-2" onSubmit={event => { event.preventDefault(); setSearch(query.trim()) }}>
        <input type="search" value={query} onChange={event => { setQuery(event.target.value); if (!event.target.value) setSearch('') }}
          aria-label={tr('Search materials')} placeholder={tr('e.g. report.pdf')} maxLength={200} className={field + ' min-w-0 flex-1'} />
        <button type="submit" className={action}>{tr('Search')}</button>
      </form>
      <select aria-label={tr('Sort by')} title={tr('Sort by')} className={field + ' max-w-full'} value={sort} onChange={event => setSort(event.target.value)}>
        <option value="name">{tr('Name')}</option><option value="recent">{tr('Recently updated')}</option>
      </select>
    </div>
    {(writable || canExport) && <div className="flex flex-wrap items-start justify-between gap-4">
    {writable && <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
      <label className={action + ' cursor-pointer bg-blue-600 text-white hover:bg-blue-500 focus-within:outline-2 focus-within:outline-blue-400'} title={tr('Choose files or drop them into the repository.')}>
        <Upload size={16} aria-hidden="true" />{tr('Upload files')}
        <input type="file" multiple className="sr-only" disabled={busy || !!progress}
          onChange={event => { void importFiles(Array.from(event.target.files ?? [])); event.target.value = '' }} />
      </label>
      </div>
      <label className="flex flex-wrap items-center gap-2 text-sm text-ink-muted" title={tr('The selected type applies to the next upload.')}>
        {tr('Material type')}
        <select value={kind} onChange={event => setKind(event.target.value)} className={field + ' max-w-full'}>
          {kinds.map(([id, label]) => <option key={id} value={id}>{tr(label)}</option>)}
        </select>
      </label>
    </div>}
    <AuditActions context={tr('Files and documentation')} items={[
      ...(writable ? [
        { label: 'New folder', icon: FolderPlus, disabled: busy || !!progress, run: () => { setOperationError(''); setOperation({ type: 'folder', folders: [] }) } },
        { label: 'Import encrypted container', icon: FileArchive, disabled: busy || !!progress, run: () => setTransfer({ type: 'import' }) },
      ] : []),
      ...(canExport ? [
        { label: 'Export audit ZIP', icon: Download, run: () => setTransfer({ type: 'zip', ids: [] }) },
        ...(parent ? [{ label: 'Export current folder', icon: Folder, run: () => setTransfer({ type: 'zip', ids: [parent] }) }] : []),
        ...(selection.length ? [{ label: 'Export selection', icon: Download, run: () => setTransfer({ type: 'zip', ids: selection }) }] : []),
      ] : []),
    ]} />
    </div>}
    {progress && <div className="flex flex-wrap items-center gap-2" role="status">
      <progress max={progress.total} value={progress.done} aria-label={tr('Upload progress')} />
      <span className="text-sm">{progress.done} / {progress.total}</span>
      <button type="button" className={action} onClick={() => upload.current?.abort()}>{tr('Cancel')}</button>
    </div>}
    {operation && <AuditDialog title={operationTitle} close={() => !busy && setOperation(undefined)}>
      <form key={operation.type + (operation.item?.id ?? '')} onSubmit={save}>
      <fieldset disabled={busy || !!progress} className="grid min-w-0 gap-4 md:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm">{tr('Name')}<input className={field + ' min-w-0'} name="name" required maxLength={240} defaultValue={operation.item?.name}
          placeholder={tr(operation.item?.isFolder || operation.type === 'folder' ? 'e.g. Network evidence' : 'e.g. report.pdf')} /></label>
        {operation.type !== 'copy' && <label className="grid gap-1 text-sm">{tr('Description')}
          <input className={field + ' min-w-0'} name="description" maxLength={4000} defaultValue={operation.item?.description} placeholder={tr('e.g. Evidence collected during the network review.')} />
        </label>}
        {operation.type !== 'folder' && <label className="grid gap-1 text-sm">{tr('Destination folder')}
          <select className={field} name="parentId" defaultValue={operation.item?.parentId ?? ''}>
            <option value="">{tr('Repository root')}</option>
            {operation.folders.filter(folder => folder.id !== operation.item?.id).map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
          </select>
        </label>}
        {operation.type === 'change' && !operation.item?.isFolder && <label className="grid gap-1 text-sm">{tr('Material type')}
          <select className={field} name="kind" defaultValue={operation.item?.kind}>
            {kinds.map(([id, label]) => <option key={id} value={id}>{tr(label)}</option>)}
          </select>
        </label>}
        <div className="flex flex-wrap justify-end gap-3 md:col-span-2">
          <button type="button" onClick={() => setOperation(undefined)} className={action}>{tr('Cancel')}</button>
          <button type="submit" className={action + ' bg-blue-600 text-white hover:bg-blue-500'}>{tr('Save')}</button>
        </div>
      </fieldset>
      {operationError && <p role="alert" className="mt-4 text-sm text-red-400">{operationError}</p>}
    </form></AuditDialog>}
    {remove && <AuditDialog title={tr('Delete')} close={() => !busy && setRemove(undefined)} size="compact">
      <p className="break-words text-sm">{tr('Delete “{{name}}”?', { name: remove.name })}</p>
      {operationError && <p role="alert" className="mt-3 text-sm text-red-400">{operationError}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className={action} disabled={busy} onClick={() => setRemove(undefined)}>{tr('Cancel')}</button>
        <button type="button" className={action + ' text-red-400'} disabled={busy} onClick={() => void run(async () => {
          await api.remove(org, audit, token, remove.id)
          setRemove(undefined)
          reload()
        }, true)}>{tr('Delete')}</button>
      </div>
    </AuditDialog>}
    {verified && <p role="status" className="break-all text-sm text-ink-muted">
      {verified.name} · {tr(verified.valid ? 'Integrity verified.' : 'Integrity check failed.')} · SHA-256 {verified.sha256}
    </p>}
    {!items && <p role="status" className="text-sm text-ink-muted">{tr('Loading…')}</p>}
    {items?.length === 0 && <p className="text-sm text-ink-muted">{tr('No materials found.')}</p>}
    <ul className="divide-y divide-edge-subtle rounded-xl border border-edge-subtle">
      {items?.map(item => <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-2 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-start gap-2 sm:gap-3">
          {canExport && <input type="checkbox" className="mt-3 size-4 shrink-0" checked={selection.includes(item.id)} aria-label={tr('Select {{name}}', { name: item.name })}
            onChange={event => {
              const checked = event.target.checked
              setSelection(previous => checked ? [...previous, item.id] : previous.filter(id => id !== item.id))
            }} />}
          <div className="min-w-0">
          <button type="button" className="flex min-h-10 items-center gap-2 rounded-lg text-start font-medium text-ink-primary hover:text-ink-link"
            onClick={() => item.isFolder ? openFolder(item) : setTransfer({ type: 'preview', item })}>
            {item.isFolder ? <Folder size={18} aria-hidden="true" className="shrink-0 text-ink-link" /> : <FileText size={18} aria-hidden="true" className="shrink-0 text-ink-muted" />}
            <span className="break-all">{item.name}</span>
          </button>
          <p className="break-words text-xs leading-relaxed text-ink-muted">
            {tr('Created')} <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString(locale())}</time>
            {' · '}{tr('Updated')} <time dateTime={item.updatedAt}>{new Date(item.updatedAt).toLocaleString(locale())}</time>
            {item.author && <> · {item.author}</>}
            {!item.isFolder && <> · {Number(item.size ?? 0).toLocaleString(locale())} B · {tr('Encrypted')}</>}
            {!item.isFolder && <> · {tr(kinds.find(([kind]) => kind === item.kind)?.[1] ?? 'Other')}</>}
            {item.description && <> · {item.description}</>}
          </p>
          </div>
        </div>
        <AuditActions context={item.name} items={fileActions(item)} />
      </li>)}
    </ul>
    {transfer?.type === 'preview' && <AuditPreview org={org} audit={audit} token={token} item={transfer.item}
      close={() => setTransfer(undefined)} succeeded={onActivity} failed={onError} />}
    {transfer?.type === 'versions' && <AuditVersions org={org} audit={audit} token={token} item={transfer.item}
      close={() => setTransfer(undefined)} succeeded={onActivity} failed={onError} canDownload={canDownload}
      select={(type, item) => setTransfer({ type, item })} />}
    {(transfer?.type === 'zip' || transfer?.type === 'download') && <AuditDownload org={org} audit={audit} token={token}
      item={transfer.type === 'download' ? transfer.item : undefined} selection={transfer.type === 'zip' ? transfer.ids : []}
      allowPlainZip={allowPlainZip} close={() => setTransfer(undefined)} succeeded={onActivity} failed={onError} />}
    {transfer?.type === 'import' && <AuditImport org={org} audit={audit} token={token} parent={parent} kind={kind}
      close={() => setTransfer(undefined)} succeeded={() => { onActivity(); reload() }} failed={onError} />}
  </div>
}
