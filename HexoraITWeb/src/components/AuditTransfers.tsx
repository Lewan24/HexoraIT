import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { auditRepositoryApi as api, type AuditMaterial, type AuditVersion } from '../api/auditRepository'
import { locale, tr, useLocale } from '../i18n'
import { renderMarkdown } from '../lib/markdown'
import { useDialogFocus } from '../lib/useDialogFocus'
import { saveTransfer } from '../lib/browserDownload'
import AuditPasswordFields from './AuditPasswordFields'

const action = 'rounded-lg border border-edge-default px-3 py-2 text-sm text-ink-primary hover:bg-navy-700 disabled:opacity-50'
const field = 'w-full rounded-lg border border-edge-default bg-navy-900 px-3 py-2 text-sm text-ink-primary'
type Access = { org: string; audit: string; token: string }
type TransferProps = Access & { close: () => void; failed: (error: unknown) => void; succeeded: () => void }

function Dialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useDialogFocus()
  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm"
    onClick={event => { if (event.target === event.currentTarget) close() }}
    onKeyDown={event => { if (event.key === 'Escape') close() }}>
    <div role="dialog" aria-modal="true" tabIndex={-1} aria-labelledby="audit-transfer-title" ref={ref}
      className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-edge-default bg-navy-800 shadow-2xl">
      <header className="flex items-start justify-between gap-3 border-b border-edge-subtle p-4">
        <h2 id="audit-transfer-title" className="min-w-0 break-words text-base font-semibold">{title}</h2>
        <button type="button" className={action} aria-label={tr('Close')} onClick={close}><X size={15} aria-hidden="true" /></button>
      </header>
      <div className="min-h-0 overflow-auto p-4">{children}</div>
    </div>
  </div>
}

export function AuditPreview({ org, audit, token, item, close, failed, succeeded }: TransferProps & { item: AuditMaterial }) {
  useLocale()
  const [preview, setPreview] = useState<{ url: string } | { text: string }>()
  const [message, setMessage] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    let url: string | undefined
    api.preview(org, audit, token, item.id, item.versionId, controller.signal).then(async response => {
      const mime = response.headers.get('Content-Type') ?? ''
      if (mime.startsWith('text/plain')) {
        const text = await response.text()
        if (!controller.signal.aborted) setPreview({ text })
      } else {
        const blob = await response.blob()
        if (!controller.signal.aborted) {
          url = URL.createObjectURL(blob)
          setPreview({ url })
        }
      }
      if (!controller.signal.aborted) succeeded()
    }).catch(error => {
      if (!controller.signal.aborted) {
        setMessage(tr('Preview is unavailable for this material.'))
        failed(error)
      }
    })
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [org, audit, token, item.id, item.versionId, succeeded, failed])

  return <Dialog title={item.name} close={close}>
    {message && <p role="alert" className="text-sm text-red-400">{message}</p>}
    {!message && !preview && <p role="status" className="text-sm text-ink-muted">{tr('Loading…')}</p>}
    {preview && ('url' in preview
      ? <iframe className="h-[68dvh] w-full border-0" title={item.name} src={preview.url} sandbox="" />
      : /\.(md|markdown)$/i.test(item.name)
        ? <div className="break-words">{renderMarkdown(preview.text)}</div>
        : <pre className="whitespace-pre-wrap break-words text-sm">{preview.text}</pre>)}
  </Dialog>
}

export function AuditDownload({ org, audit, token, item, selection, allowPlainZip, close, failed, succeeded }: TransferProps & {
  item?: AuditMaterial; selection: string[]; allowPlainZip: boolean
}) {
  useLocale()
  const [busy, setBusy] = useState(false)
  const [plain, setPlain] = useState(false)
  const [error, setError] = useState('')
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (abort.current) return
    const form = event.currentTarget
    const data = new FormData(form)
    const value = (key: string) => String(data.get(key) ?? '')
    const auditPassword = value('auditPassword')
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setError('')
    try {
      const mode = value('mode')
      const name = item ? item.name + (mode === 'encrypted' ? '.hxaudit' : '') : 'audit.zip'
      const written = await saveTransfer(name, () => item
        ? api.download(org, audit, token, item.id, { mode, auditPassword, versionId: item.versionId }, controller.signal)
        : api.zip(org, audit, token, { auditPassword, accountPassword: value('accountPassword'),
          plaintext: plain, confirmPlaintext: data.has('confirmPlaintext'), includeManifest: data.has('manifest'),
          wholeRepository: selection.length === 0, materialIds: selection }, controller.signal), controller.signal)
      if (written) { succeeded(); close() }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : tr('Request failed'))
        failed(failure)
      }
    } finally { form.reset(); setPlain(false); setBusy(false); abort.current = null }
  }
  return <Dialog title={tr(item ? 'Download material' : 'Export audit ZIP')} close={close}>
    <form onSubmit={event => void submit(event)} className="max-w-xl space-y-3">
      <fieldset disabled={busy} className="space-y-3">
        {item ? <label className="grid gap-1 text-sm">{tr('Download mode')}
          <select name="mode" className={field}>
            <option value="encrypted">{tr('Encrypted container')}</option>
            <option value="plaintext">{tr('Decrypted file')}</option>
          </select>
        </label> : <>
          <p className="text-sm text-ink-muted">{tr(selection.length ? 'Export selected materials.' : 'Export the entire repository.')}</p>
          <p className="text-sm text-ink-muted">{tr('ZIP entry names and folder structure may be visible even when encrypted.')}</p>
          <label className="flex gap-2 text-sm"><input type="checkbox" name="manifest" defaultChecked />{tr('Include SHA-256 manifest')}</label>
          {allowPlainZip && <label className="flex gap-2 text-sm"><input type="checkbox" checked={plain} onChange={event => setPlain(event.target.checked)} />
            {tr('Export ZIP without a password')}</label>}
          {plain && <label className="flex gap-2 text-sm text-amber-400"><input type="checkbox" name="confirmPlaintext" required />
            {tr('I understand that anyone with this ZIP can read its contents.')}</label>}
          <label className="grid gap-1 text-sm">{tr('Account password')}
            <input name="accountPassword" type="password" autoComplete="current-password" className={field} required maxLength={1024} />
          </label>
        </>}
        <AuditPasswordFields setup={false} disabled={busy} />
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button type="submit" className={action}>{tr(busy ? 'Preparing download…' : 'Download')}</button>
      </fieldset>
      {busy && <button type="button" className={action} onClick={() => abort.current?.abort()}>{tr('Cancel transfer')}</button>}
    </form>
  </Dialog>
}

export function AuditImport({ org, audit, token, parent, kind, close, failed, succeeded }: TransferProps & {
  parent: string | null; kind: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (abort.current) return
    const form = event.currentTarget
    const data = new FormData(form)
    const file = data.get('file')
    if (!(file instanceof File) || !file.size) return
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setError('')
    try {
      await api.importContainer(org, audit, token, file, { name: String(data.get('name') ?? ''),
        parentId: parent, kind, exportPassword: String(data.get('exportPassword') ?? '') }, controller.signal)
      succeeded()
      close()
    } catch (failure) {
      if (!controller.signal.aborted) { setError(failure instanceof Error ? failure.message : tr('Request failed')); failed(failure) }
    }
    finally { abort.current = null; setBusy(false) }
  }
  return <Dialog title={tr('Import encrypted container')} close={close}>
    <form onSubmit={event => void submit(event)} className="max-w-xl">
      <fieldset disabled={busy} className="space-y-3">
        <label className="grid gap-1 text-sm">{tr('Encrypted container')}
          <input type="file" name="file" accept=".hxaudit" className={field} required />
        </label>
        <label className="grid gap-1 text-sm">{tr('Imported file name')}
          <input name="name" className={field} maxLength={240} required />
        </label>
        <label className="grid gap-1 text-sm">{tr('Container password')}
          <input name="exportPassword" type="password" maxLength={1024} minLength={16} className={field} required autoComplete="off" />
        </label>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button type="submit" className={action}>{tr(busy ? 'Importing…' : 'Import')}</button>
      </fieldset>
    </form>
  </Dialog>
}

export function AuditChangePassword({ org, audit, token, failed, succeeded }: Omit<TransferProps, 'close'>) {
  const [busy, setBusy] = useState(false)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    const value = (key: string) => String(data.get(key) ?? '')
    setBusy(true)
    try {
      await api.changePassword(org, audit, token, {
        auditPassword: value('current'), accountPassword: value('accountPassword'),
        newPassword: value('auditPassword'), confirmation: value('passwordConfirmation'),
      })
      succeeded()
    } catch (failure) { failed(failure) }
    finally { form.reset(); setBusy(false) }
  }
  return <form className="max-w-lg space-y-3" onSubmit={event => void submit(event)}>
    <fieldset disabled={busy} className="space-y-3">
      <legend className="mb-2 font-semibold">{tr('Change audit password')}</legend>
      <p className="text-sm text-ink-muted">{tr('Changing the audit password leaves previously downloaded copies and archives accessible with their original password.')}</p>
      <label className="grid gap-1 text-sm">{tr('Account password')}
        <input name="accountPassword" type="password" autoComplete="current-password" className={field} required maxLength={1024} />
      </label>
      <label className="grid gap-1 text-sm">{tr('Current audit password')}
        <input name="current" type="password" autoComplete="current-password" className={field} required maxLength={1024} minLength={16} />
      </label>
      <AuditPasswordFields setup disabled={busy} />
      <button type="submit" className={action}>{tr(busy ? 'Saving…' : 'Change audit password')}</button>
    </fieldset>
  </form>
}

export function AuditVersions({ org, audit, token, item, close, failed, succeeded, select, canDownload }: TransferProps & {
  item: AuditMaterial; select: (mode: 'preview' | 'download', item: AuditMaterial) => void; canDownload: boolean
}) {
  useLocale()
  const [versions, setVersions] = useState<AuditVersion[]>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api.versions(org, audit, token, item.id, controller.signal).then(result => {
      if (!controller.signal.aborted) { setVersions(result); succeeded() }
    }).catch(failure => {
      if (!controller.signal.aborted) { setError(tr('Versions could not be loaded.')); failed(failure) }
    })
    return () => controller.abort()
  }, [org, audit, token, item.id, succeeded, failed])

  return <Dialog title={tr('File versions') + ' · ' + item.name} close={close}>
    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    {!versions && !error && <p role="status" className="text-sm text-ink-muted">{tr('Loading…')}</p>}
    {versions?.length === 0 && <p className="text-sm text-ink-muted">{tr('No versions found.')}</p>}
    <ol className="divide-y divide-edge-subtle">
      {versions?.map(version => {
        const selected = { ...item, versionId: version.id, version: version.number, size: version.size }
        return <li key={version.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">{tr('Version')} {version.number}</p>
            <p className="text-xs text-ink-muted"><time dateTime={version.createdAt}>{new Date(version.createdAt).toLocaleString(locale())}</time>
              {' · '}{version.size.toLocaleString(locale())} B {version.author && <> · {version.author}</>}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" className={action} onClick={() => select('preview', selected)}>{tr('Preview')}</button>
            {canDownload && <button type="button" className={action} onClick={() => select('download', selected)}>{tr('Download')}</button>}
          </div>
        </li>
      })}
    </ol>
  </Dialog>
}
