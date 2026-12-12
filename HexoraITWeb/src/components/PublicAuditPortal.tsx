import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Archive, ArrowRight, ChevronLeft, ChevronRight, Clock3, Download, Eye, FileText, Folder, FolderOpen, LockKeyhole, LogOut, Search, ShieldCheck } from 'lucide-react'
import { publicAuditApi as portal, type PublicAuditMaterial, type PublicInfo, type PublicSession } from '../api/auditSharing'
import { ApiError } from '../api/errors'
import { locale, tr, useLocale } from '../i18n'
import { saveTransfer } from '../lib/browserDownload'
import { AuditActions, AuditDialog } from './AuditOverlays'
import './public-audit.css'

function redirectConfigured(error: unknown) {
  return error instanceof ApiError && error.status === 403 &&
    (error.details as { redirect?: boolean } | undefined)?.redirect === true
}

export default function PublicAuditPortal() {
  useLocale()
  const [code] = useState(() => window.location.hash.slice(1))
  const [info, setInfo] = useState<PublicInfo>()
  const [session, setSession] = useState<PublicSession>()
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    portal.info(code, controller.signal).then(result => {
      if (!controller.signal.aborted) { setInfo(result); setReady(true) }
    }).catch(error => {
      if (controller.signal.aborted) return
      if (redirectConfigured(error)) portal.redirectDenied(code)
      setReady(true)
      setFailed(true)
    })
    return () => controller.abort()
  }, [code])

  const reset = useCallback(() => { setSession(undefined); setFailed(false) }, [])
  useEffect(() => {
    if (!session) return
    const delay = Math.max(0, Date.parse(session.expiresAt) - Date.now())
    const id = window.setTimeout(reset, delay)
    return () => window.clearTimeout(id)
  }, [session, reset])

  const authenticate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const password = String(new FormData(form).get('password') ?? '')
    setBusy(true)
    setFailed(false)
    try { setSession(await portal.authenticate(code, password)); setConfirmed(true) }
    catch (error) {
      if (redirectConfigured(error)) portal.redirectDenied(code)
      setFailed(true)
    } finally { form.reset(); setBusy(false) }
  }
  const logout = () => {
    if (session) void portal.logout(session.token).catch(() => {})
    reset()
  }
  const details = session?.link ?? info

  return <main className="public-audit" data-signed-in={!!session}>
    <div className="public-audit-shell">
      <header className="public-audit-top">
        <div className="public-audit-brand"><ShieldCheck aria-hidden="true" size={20} />HexoraIT</div>
        {session && <AuditActions items={[{ label: 'Sign out', icon: LogOut, run: logout }]} />}
      </header>
      <section className="public-audit-hero" aria-labelledby="public-audit-title">
        <div className="public-audit-mark">{session ? <FolderOpen aria-hidden="true" size={24} /> : <LockKeyhole aria-hidden="true" size={24} />}</div>
        <div className="public-audit-heading">
          <h1 id="public-audit-title">{details?.publicTitle ?? tr('Shared audit materials')}</h1>
          {details?.publicDescription && <p className="public-audit-description">{details.publicDescription}</p>}
          {details && <p className="public-audit-expiry"><Clock3 size={15} aria-hidden="true" /><span>{tr('Link expires')} <time dateTime={details.expiresAt}>
          {new Date(details.expiresAt).toLocaleString(locale())}
          </time></span></p>}
        </div>
      </section>
      {!session && <section className="public-audit-card public-audit-login" aria-label={tr('Unlock materials')}>
        {!ready && <p role="status">{tr('Loading…')}</p>}
        {ready && !session && !info && <p role="alert">{tr('Access to this link is unavailable.')}</p>}
        {ready && !session && info && <form onSubmit={event => void authenticate(event)} className="public-audit-form">
          <p className="public-audit-confidential"><LockKeyhole size={17} aria-hidden="true" />{tr('These materials are confidential. Enter the password provided by the audit owner.')}</p>
          {confirmed && !failed && <p role="status">{tr('Sign in again to continue.')}</p>}
          <label>{tr('Link password')}<input type="password" autoComplete="current-password" name="password" maxLength={1024} required disabled={busy} /></label>
          {failed && <p role="alert">{tr('Access to this link is unavailable.')}</p>}
          <button type="submit" className="public-audit-primary" disabled={busy}>{tr(busy ? 'Verifying…' : 'Unlock materials')}</button>
        </form>}
      </section>}
      {session && <PublicFiles session={session} expired={reset} />}
    </div>
  </main>
}

function PublicFiles({ session, expired }: { session: PublicSession; expired: () => void }) {
  const [items, setItems] = useState<PublicAuditMaterial[]>()
  const [more, setMore] = useState(false)
  const [path, setPath] = useState<PublicAuditMaterial[]>([])
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<PublicAuditMaterial>()
  const [detail, setDetail] = useState<PublicAuditMaterial>()
  const [archive, setArchive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const transfer = useRef<AbortController | null>(null)
  const parent = path.at(-1)?.id ?? null
  const token = session.token

  useEffect(() => {
    const controller = new AbortController()
    portal.list(token, parent, search, page, controller.signal).then(result => {
      if (!controller.signal.aborted) { setItems(result.items); setMore(result.more); setError('') }
    }).catch(failure => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 403) expired()
      else setError(tr('Materials could not be loaded.'))
    })
    return () => controller.abort()
  }, [token, parent, search, page, expired, retry])

  useEffect(() => () => transfer.current?.abort(), [])
  const navigate = (next: PublicAuditMaterial[]) => {
    if ((next.at(-1)?.id ?? null) !== parent || search || page !== 1) setItems(undefined)
    setError('')
    setPath(next)
    setPage(1)
    setQuery('')
    setSearch('')
  }

  const download = async (file?: PublicAuditMaterial, password?: string) => {
    if (transfer.current) return
    const controller = new AbortController()
    transfer.current = controller
    setBusy(true)
    setError('')
    try {
      const completed = await saveTransfer(file?.name ?? 'audit.zip', () => file ? portal.download(token, file.id, controller.signal)
        : portal.zip(token, password ?? '', controller.signal), controller.signal)
      if (completed) setArchive(false)
    } catch (failure) {
      if (!controller.signal.aborted) {
        if (file && failure instanceof ApiError && failure.status === 403) {
          setError(tr('This file cannot be downloaded. The link permissions or download limit may have changed.'))
        } else setError(tr('The download could not be completed.'))
      }
    } finally { setBusy(false); transfer.current = null }
  }

  const open = (item: PublicAuditMaterial) => {
    if (item.folder) navigate(search ? [item] : [...path, item])
    else if (session.link.preview) { setError(''); setPreview(item) }
    else { setError(''); setDetail(item) }
  }
  const formatSize = (size: number) => {
    const unit = size >= 1048576 ? 'MB' : size >= 1024 ? 'KB' : 'B'
    const amount = unit === 'MB' ? size / 1048576 : unit === 'KB' ? size / 1024 : size
    return new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(amount) + ' ' + unit
  }
  const setSearchPage = (value: string) => {
    if (value !== search || page !== 1) setItems(undefined)
    setSearch(value)
    setPage(1)
  }

  return <section className="public-audit-files public-audit-card" aria-labelledby="public-audit-files-title">
    <header className="public-audit-files-top">
      <div>
        <h2 id="public-audit-files-title">{tr('Shared audit materials')}</h2>
        <p>{items ? tr('{{count}} items on this page', { count: String(items.length) }) : tr('Loading…')}</p>
      </div>
      {session.link.archive && <button type="button" className="public-audit-primary public-audit-icon-label" disabled={busy} onClick={() => { setError(''); setArchive(true) }}>
        <Archive size={17} aria-hidden="true" />{tr('Download ZIP')}
      </button>}
    </header>
    {archive && <AuditDialog title={tr('Download ZIP')} close={() => !busy && setArchive(false)} size="compact">
      <form className="public-audit-form" onSubmit={event => {
      event.preventDefault()
      const form = event.currentTarget
      const password = String(new FormData(form).get('password') ?? '')
      form.reset()
      void download(undefined, password)
    }}>
      <p className="public-audit-muted">{tr('The ZIP uses the link password. File and folder names may be visible.')}</p>
      <label>{tr('Link password')}<input type="password" name="password" maxLength={1024} required disabled={busy} /></label>
      <div className="public-audit-controls">
        <button type="submit" className="public-audit-primary" disabled={busy}>{tr('Download ZIP')}</button>
        {busy && <button type="button" onClick={() => transfer.current?.abort()}>{tr('Cancel transfer')}</button>}
      </div>
      {error && <p role="alert">{error}</p>}
    </form></AuditDialog>}
    <nav className="public-audit-path" aria-label={tr('Folder path')}>
      <button type="button" aria-current={!search && !path.length ? 'page' : undefined} onClick={() => navigate([])}><FolderOpen size={16} aria-hidden="true" />{tr('All materials')}</button>
      {path.map((folder, index) => <button type="button" key={folder.id} aria-current={index === path.length - 1 ? 'page' : undefined}
        onClick={() => navigate(path.slice(0, index + 1))}><ChevronRight size={14} aria-hidden="true" /><span>{folder.name}</span></button>)}
    </nav>
    <form className="public-audit-search" role="search" onSubmit={event => {
      event.preventDefault()
      setSearchPage(query.trim())
    }}>
      <Search size={18} aria-hidden="true" />
      <input type="search" aria-label={tr('Search materials')} placeholder={tr('Search materials')} value={query} maxLength={200}
        onChange={event => { setQuery(event.target.value); if (!event.target.value) setSearchPage('') }} />
      <button type="submit" aria-label={tr('Search')} title={tr('Search')}><span>{tr('Search')}</span><ArrowRight size={18} aria-hidden="true" /></button>
    </form>
    {search && <p className="public-audit-muted">{tr('Search results for “{{query}}”', { query: search })}</p>}
    {busy && !archive && !preview && !detail && <div className="public-audit-controls">
      <span role="status">{tr('Preparing download…')}</span><button type="button" onClick={() => transfer.current?.abort()}>{tr('Cancel transfer')}</button>
    </div>}
    {error && !archive && !preview && !detail && <div className="public-audit-empty">
      <p role="alert">{error}</p>
      {!items && <button type="button" onClick={() => { setError(''); setRetry(value => value + 1) }}>{tr('Retry')}</button>}
    </div>}
    {!items && !error && <p className="public-audit-empty" role="status">{tr('Loading…')}</p>}
    {items?.length === 0 && <p className="public-audit-empty"><FolderOpen size={24} aria-hidden="true" />{tr('No materials found.')}</p>}
    <ul className="public-audit-items">
      {items?.map(item => <li key={item.id}>
        <button type="button" className="public-audit-item" onClick={() => open(item)}>
          <span className="public-audit-file-mark" data-folder={item.folder}>{item.folder ? <Folder size={20} aria-hidden="true" /> : <FileText size={19} aria-hidden="true" />}</span>
          <span className="public-audit-file-label">
            <strong>{item.name}</strong>
            <small>{item.folder ? tr('Folder') : [tr('File'), item.size != null ? formatSize(item.size) : ''].filter(Boolean).join(' · ')}</small>
          </span>
          {item.folder && <ChevronRight className="public-audit-item-arrow" size={16} aria-hidden="true" />}
        </button>
        {!item.folder && <AuditActions context={item.name} items={[
          ...(session.link.preview ? [{ label: 'Preview', icon: Eye, run: () => open(item) }] : []),
          ...(session.link.download ? [{ label: 'Download', icon: Download, disabled: busy, run: () => void download(item) }] : []),
        ]} />}
      </li>)}
    </ul>
    {(more || page > 1) && <div className="public-audit-pagination">
      <button type="button" className="public-audit-icon-label" disabled={page === 1} onClick={() => { setItems(undefined); setPage(current => current - 1) }}><ChevronLeft size={16} aria-hidden="true" />{tr('Previous')}</button>
      <span className="public-audit-muted">{tr('Page {{page}}', { page: String(page) })}</span>
      <button type="button" className="public-audit-icon-label" disabled={!more} onClick={() => { setItems(undefined); setPage(current => current + 1) }}>{tr('Next')}<ChevronRight size={16} aria-hidden="true" /></button>
    </div>}
    {preview && <PublicPreview file={preview} token={token} close={() => { setPreview(undefined); setError('') }}
      controls={session.link.download && <DownloadControl error={error} busy={busy} download={() => void download(preview)} cancel={() => transfer.current?.abort()} />} />}
    {detail && <AuditDialog title={detail.name} close={() => { setDetail(undefined); setError('') }} size="compact">
      <p className="public-audit-muted">{detail.size == null ? tr('File') : formatSize(detail.size)}</p>
      {session.link.download && <DownloadControl error={error} busy={busy} download={() => void download(detail)} cancel={() => transfer.current?.abort()} />}
    </AuditDialog>}
  </section>
}

function DownloadControl({ error, busy, download, cancel }: { error: string; busy: boolean; download: () => void; cancel: () => void }) {
  return <div className="public-audit-download">
    <div className="public-audit-controls">
      <button type="button" className="public-audit-primary public-audit-icon-label" disabled={busy} onClick={download}><Download size={17} aria-hidden="true" />{tr(busy ? 'Preparing download…' : 'Download')}</button>
      {busy && <button type="button" onClick={cancel}>{tr('Cancel transfer')}</button>}
    </div>
    {error && <p role="alert">{error}</p>}
  </div>
}

function PublicPreview({ file, token, close, controls }: { file: PublicAuditMaterial; token: string; close: () => void; controls?: React.ReactNode }) {
  const [body, setBody] = useState<{ text: string } | { url: string }>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let url: string | undefined
    portal.preview(token, file.id, controller.signal).then(async response => {
      if (response.headers.get('Content-Type')?.startsWith('text/plain')) {
        const text = await response.text()
        if (!controller.signal.aborted) setBody({ text })
      } else {
        const blob = await response.blob()
        if (!controller.signal.aborted) { url = URL.createObjectURL(blob); setBody({ url }) }
      }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [file.id, token])

  return <AuditDialog title={file.name} close={close}>
    {controls}
    <div className="public-audit-preview">
      {failed && <p role="alert">{tr('Preview is unavailable for this material.')}</p>}
      {!failed && !body && <p role="status">{tr('Loading…')}</p>}
      {body && ('url' in body ? <iframe title={file.name} src={body.url} sandbox="" /> : <pre>{body.text}</pre>)}
    </div>
  </AuditDialog>
}
