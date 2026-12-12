import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { FileText, Folder, LockKeyhole, Shield, X } from 'lucide-react'
import { publicAuditApi as portal, type PublicAuditMaterial, type PublicInfo, type PublicSession } from '../api/auditSharing'
import { ApiError } from '../api/errors'
import { locale, tr, useLocale } from '../i18n'
import { saveTransfer } from '../lib/browserDownload'
import { useDialogFocus } from '../lib/useDialogFocus'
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

  return <main className="public-audit">
    <div className="public-audit-shell">
      <header className="public-audit-brand"><Shield aria-hidden="true" size={22} />HexoraIT</header>
      <section className="public-audit-card" aria-labelledby="public-audit-title">
        <h1 id="public-audit-title">{details?.publicTitle ?? tr('Shared audit materials')}</h1>
        {details?.publicDescription && <p className="public-audit-description">{details.publicDescription}</p>}
        {details && <p className="public-audit-muted">{tr('Link expires')} <time dateTime={details.expiresAt}>
          {new Date(details.expiresAt).toLocaleString(locale())}
        </time></p>}
        {!ready && <p role="status">{tr('Loading…')}</p>}
        {ready && !session && !info && <p role="alert">{tr('Access to this link is unavailable.')}</p>}
        {ready && !session && info && <form onSubmit={event => void authenticate(event)} className="public-audit-form">
          <p className="public-audit-confidential"><LockKeyhole size={17} aria-hidden="true" />{tr('These materials are confidential. Enter the password provided by the audit owner.')}</p>
          {confirmed && !failed && <p role="status">{tr('Sign in again to continue.')}</p>}
          <label>{tr('Link password')}<input type="password" autoComplete="current-password" name="password" maxLength={1024} required disabled={busy} /></label>
          {failed && <p role="alert">{tr('Access to this link is unavailable.')}</p>}
          <button type="submit" className="public-audit-primary" disabled={busy}>{tr(busy ? 'Verifying…' : 'Unlock materials')}</button>
        </form>}
        {session && <PublicFiles session={session} logout={logout} expired={reset} />}
      </section>
    </div>
  </main>
}

function PublicFiles({ session, logout, expired }: { session: PublicSession; logout: () => void; expired: () => void }) {
  const [items, setItems] = useState<PublicAuditMaterial[]>()
  const [more, setMore] = useState(false)
  const [path, setPath] = useState<PublicAuditMaterial[]>([])
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<PublicAuditMaterial>()
  const [archive, setArchive] = useState(false)
  const [busy, setBusy] = useState(false)
  const transfer = useRef<AbortController | null>(null)
  const parent = path.at(-1)?.id ?? null
  const token = session.token

  useEffect(() => {
    const controller = new AbortController()
    portal.list(token, parent, search, page, controller.signal).then(result => {
      if (!controller.signal.aborted) { setItems(result.items); setMore(result.more) }
    }).catch(failure => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 403) expired()
      else setError(tr('Materials could not be loaded.'))
    })
    return () => controller.abort()
  }, [token, parent, search, page, expired])

  useEffect(() => () => transfer.current?.abort(), [])
  const navigate = (next: PublicAuditMaterial[]) => {
    setItems(undefined)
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
    } catch {
      if (!controller.signal.aborted) setError(tr('The download could not be completed.'))
    } finally { setBusy(false); transfer.current = null }
  }

  return <div className="public-audit-files">
    <div className="public-audit-controls">
      <button type="button" onClick={logout}>{tr('Sign out')}</button>
      {session.link.archive && <button type="button" disabled={busy} onClick={() => setArchive(true)}>{tr('Download ZIP')}</button>}
      {busy && <button type="button" onClick={() => transfer.current?.abort()}>{tr('Cancel transfer')}</button>}
    </div>
    {archive && <form className="public-audit-form" onSubmit={event => {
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
        <button type="button" onClick={() => setArchive(false)} disabled={busy}>{tr('Cancel')}</button>
      </div>
    </form>}
    <nav className="public-audit-controls" aria-label={tr('Folder path')}>
      <button type="button" onClick={() => navigate([])}>{tr('Repository root')}</button>
      {path.map((folder, index) => <button type="button" key={folder.id} aria-current={index === path.length - 1 ? 'page' : undefined}
        onClick={() => navigate(path.slice(0, index + 1))}>{folder.name}</button>)}
    </nav>
    <form className="public-audit-controls" onSubmit={event => {
      event.preventDefault()
      setSearch(query.trim())
      setPage(1)
    }}>
      <input type="search" aria-label={tr('Search materials')} placeholder={tr('Search materials')} value={query} maxLength={200}
        onChange={event => { setQuery(event.target.value); if (!event.target.value) { setSearch(''); setPage(1) } }} />
      <button type="submit">{tr('Search')}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {!items && !error && <p role="status">{tr('Loading…')}</p>}
    {items?.length === 0 && <p>{tr('No materials found.')}</p>}
    <ul className="public-audit-items">
      {items?.map(item => <li key={item.id}>
        {item.folder
          ? <button type="button" className="public-audit-folder" onClick={() => navigate(search ? [item] : [...path, item])}>
            <Folder size={17} aria-hidden="true" />{item.name}
          </button>
          : <><span className="public-audit-filename"><FileText size={17} aria-hidden="true" />{item.name}</span>
            <div className="public-audit-controls">
              {session.link.preview && <button type="button" onClick={() => setPreview(item)}>{tr('Preview')}</button>}
              {session.link.download && <button type="button" disabled={busy} onClick={() => void download(item)}>{tr('Download')}</button>}
            </div>
          </>}
      </li>)}
    </ul>
    {(more || page > 1) && <div className="public-audit-controls">
      <button type="button" disabled={page === 1} onClick={() => setPage(current => current - 1)}>{tr('Previous')}</button>
      <button type="button" disabled={!more} onClick={() => setPage(current => current + 1)}>{tr('Next')}</button>
    </div>}
    {preview && <PublicPreview file={preview} token={token} close={() => setPreview(undefined)} />}
  </div>
}

function PublicPreview({ file, token, close }: { file: PublicAuditMaterial; token: string; close: () => void }) {
  const dialog = useDialogFocus()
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

  return <div className="public-audit-overlay" onKeyDown={event => { if (event.key === 'Escape') close() }}>
    <div className="public-audit-preview public-audit-card" ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="shared-preview-title">
      <div className="public-audit-controls">
        <h2 id="shared-preview-title">{file.name}</h2>
        <button type="button" aria-label={tr('Close')} onClick={close}><X size={17} aria-hidden="true" /></button>
      </div>
      {failed && <p role="alert">{tr('Preview is unavailable for this material.')}</p>}
      {!failed && !body && <p role="status">{tr('Loading…')}</p>}
      {body && ('url' in body ? <iframe title={file.name} src={body.url} sandbox="" /> : <pre>{body.text}</pre>)}
    </div>
  </div>
}
