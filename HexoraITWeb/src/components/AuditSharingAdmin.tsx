import { useEffect, useState, type FormEvent } from 'react'
import { Ban, ChartNoAxesColumn, ClipboardCopy, FolderClosed, KeyRound, Link2, Pencil, Plus, RefreshCw, Shield, Trash2, Unlock } from 'lucide-react'
import { auditSharingApi as api, type ShareLink, type ShareSettings } from '../api/auditSharing'
import { auditRepositoryApi, type AuditMaterial } from '../api/auditRepository'
import { tr, useLocale, locale } from '../i18n'
import { copyText } from '../lib/clipboard'
import { randomPassword } from '../lib/passwordGenerator'
import { ApiError } from '../api/errors'
import AuditHelp from './AuditHelp'
import AuditPasswordFields from './AuditPasswordFields'
import AuditLinkStatistics from './AuditLinkStatistics'
import { AuditActions, AuditDialog } from './AuditOverlays'

const action = 'min-h-11 rounded-xl border border-edge-default px-3.5 py-2 text-sm text-ink-primary hover:bg-navy-700 disabled:opacity-50'
const field = 'w-full rounded-lg border border-edge-default bg-navy-900 px-3 py-2 text-sm text-ink-primary'
const panel = 'space-y-5 rounded-2xl border border-edge-subtle bg-navy-800 p-4 sm:p-6'
const group = 'min-w-0 space-y-4 rounded-lg border border-edge-subtle p-4'
const message = (error: unknown) => error instanceof Error ? tr(error.message) : tr('Request failed')
type Panel = { type: 'create' } | { type: 'edit' | 'scope' | 'blocks' | 'password' | 'statistics'; link: ShareLink }
const titles: Record<Panel['type'], string> = {
  create: 'New public link', edit: 'Edit public link', scope: 'Shared items',
  blocks: 'IP blocks', password: 'Change link password', statistics: 'Link statistics',
}

export default function AuditSharingAdmin({ org, audit, token, writable, canReadBlocks, canWriteBlocks, canReadStatistics, onSessionError }: {
  org: string; audit: string; token?: string; writable: boolean; canReadBlocks: boolean; canWriteBlocks: boolean;
  canReadStatistics: boolean
  onSessionError: (error: unknown) => void
}) {
  useLocale()
  const [data, setData] = useState<Awaited<ReturnType<typeof api.list>>>()
  const [revision, setRevision] = useState(0)
  const [panelType, setPanelType] = useState<Panel>()
  const [confirmation, setConfirmation] = useState<{ link: ShareLink; type: 'revoke' | 'rotate-url' }>()
  const [status, setStatus] = useState('')
  const [fault, setFault] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  const refresh = () => setRevision(value => value + 1)
  const closePanel = () => setPanelType(undefined)

  useEffect(() => {
    let current = true
    api.list(org, audit).then(result => { if (current) { setData(result); setNow(Date.now()) } })
      .catch(error => { if (current) setFault(message(error)) })
    return () => { current = false }
  }, [org, audit, revision])

  const run = async (operation: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setFault('')
    setStatus('')
    try { await operation() }
    catch (error) { setFault(message(error)) }
    finally { setBusy(false) }
  }
  const linkAction = (link: ShareLink, action: string) => {
    void run(async () => { await api.action(org, audit, link.id, action); refresh() })
  }

  return <section className={panel} aria-label={tr('Public sharing')}>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-1">
        <h2 className="inline-flex items-center gap-2 text-lg font-semibold"><Link2 size={19} aria-hidden="true" />{tr('Public sharing')}</h2>
        <AuditHelp label="Public sharing" hint="Recipients use their link password and see only the chosen materials." />
      </div>
      {data?.available && data.canCreate && writable && <button type="button" className={action + ' inline-flex items-center gap-2 bg-blue-600 text-white hover:bg-blue-500'} disabled={!token || busy}
        onClick={() => setPanelType({ type: 'create' })}><Plus size={16} aria-hidden="true" />{tr('New public link')}</button>}
    </header>
    {data?.available && data.canCreate && !token && writable && <p className="text-sm text-ink-muted">{tr('Unlock the repository to create a public link.')}</p>}
    {data && !data.available && <p className="text-sm text-ink-muted">{tr('Public sharing is disabled on this installation.')}</p>}
    {fault && <p role="alert" className="text-sm text-red-400">{fault}</p>}
    {status && <p role="status" className="text-sm text-ink-muted">{status}</p>}
    {!data && !fault && <p role="status" className="text-sm text-ink-muted">{tr('Loading…')}</p>}
    {data?.links.length === 0 && <p className="text-sm text-ink-muted">{tr('No public links.')}</p>}
    <ul className="space-y-3">
      {data?.links.map(link => <li key={link.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-xl border border-edge-subtle bg-navy-900/45 p-3 sm:p-4">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 break-all font-semibold">{link.name}</h3>
            <span className="rounded-full bg-navy-700 px-2.5 py-1 text-xs text-ink-primary">
              {tr(link.revoked ? 'Revoked' : new Date(link.expiresAt).getTime() <= now ? 'Expired' : link.enabled ? 'Active' : 'Disabled')}
            </span>
          </div>
        <p className="text-sm text-ink-muted">
          {tr('Link expires')} {new Date(link.expiresAt).toLocaleString(locale())}
          {' · '}{tr('Shared items')} {link.scopeCount} {' · '}{tr('Downloads')} {link.downloadsUsed}{link.downloadLimit != null ? ' / ' + link.downloadLimit : ''}
        </p>
        <p className="text-xs text-ink-muted">{tr('Created')} {new Date(link.createdAt).toLocaleString(locale())}
          {link.creator && <> · {link.creator}</>}
          {link.lastActivity && <> · {tr('Last activity')} {new Date(link.lastActivity).toLocaleString(locale())}</>}
        </p>
        {canReadStatistics && link.views != null && <p className="text-xs text-ink-muted">{tr('Views')} {link.views}
          {' · '}{tr('Successful authentications')} {link.successfulLogins} {' · '}{tr('Failed authentications')} {link.failedLogins}
          {' · '}{tr('Active IP blocks')} {link.blocked}</p>}
        </div>
        <AuditActions context={link.name} items={[
          ...(!link.revoked ? [
            { label: 'Copy URL', icon: ClipboardCopy, disabled: busy, run: () => void run(async () => {
              const url = new URL('/share', window.location.origin)
              url.hash = link.code
              if (await copyText(url.href)) setStatus(tr('Link copied.'))
            }) },
            { label: 'Shared items', icon: FolderClosed, disabled: !token, run: () => setPanelType({ type: 'scope', link }) },
            ...(writable ? [
              { label: 'Edit public link', icon: Pencil, run: () => setPanelType({ type: 'edit', link }) },
              { label: link.enabled ? 'Disable link' : 'Enable link', icon: link.enabled ? Ban : Unlock, disabled: busy, run: () => linkAction(link, link.enabled ? 'disable' : 'enable') },
              { label: 'Change link password', icon: KeyRound, run: () => setPanelType({ type: 'password', link }) },
              { label: 'Generate new URL', icon: RefreshCw, disabled: busy, run: () => setConfirmation({ link, type: 'rotate-url' }) },
              { label: 'Revoke link', icon: Trash2, disabled: busy, danger: true, run: () => setConfirmation({ link, type: 'revoke' }) },
            ] : []),
          ] : []),
          ...(canReadBlocks ? [{ label: 'IP blocks', icon: Shield, run: () => setPanelType({ type: 'blocks', link }) }] : []),
          ...(canReadStatistics ? [{ label: 'Link statistics', icon: ChartNoAxesColumn, run: () => setPanelType({ type: 'statistics', link }) }] : []),
        ]} />
      </li>)}
    </ul>
    {confirmation && <AuditDialog size="compact" title={tr(confirmation.type === 'revoke' ? 'Revoke link' : 'Generate new URL')} close={() => setConfirmation(undefined)}>
      <p className="text-sm">{tr(confirmation.type === 'revoke' ? 'Permanently revoke this link?' : 'Replace the URL and revoke its existing sessions?')}</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className={action} onClick={() => setConfirmation(undefined)}>{tr('Cancel')}</button>
        <button type="button" className={action} onClick={() => { linkAction(confirmation.link, confirmation.type); setConfirmation(undefined) }}>
          {tr(confirmation.type === 'revoke' ? 'Revoke link' : 'Generate new URL')}
        </button>
      </div>
    </AuditDialog>}
    {panelType && (panelType.type !== 'create' && panelType.type !== 'scope' || !!token) && <AuditDialog title={tr(titles[panelType.type])} close={closePanel}>
    {panelType.type === 'create' && token && data?.available && <LinkEditor org={org} audit={audit} token={token}
      defaultDays={data.defaultLifetimeDays} maximumDays={data.maximumLifetimeDays} close={closePanel} saved={() => { closePanel(); refresh() }} failed={onSessionError} />}
    {panelType.type === 'edit' && <LinkEditor key={panelType.link.id} org={org} audit={audit} link={panelType.link}
      defaultDays={data?.defaultLifetimeDays ?? 7} maximumDays={data?.maximumLifetimeDays} close={closePanel} saved={() => { closePanel(); refresh() }} failed={onSessionError} />}
    {panelType?.type === 'scope' && token && <SharedScope key={panelType.link.id} org={org} audit={audit} token={token}
      link={panelType.link} writable={writable} changed={refresh} close={() => setPanelType(undefined)} />}
    {panelType?.type === 'password' && <ChangeLinkPassword org={org} audit={audit} link={panelType.link}
      close={() => setPanelType(undefined)} saved={() => { setPanelType(undefined); refresh() }} />}
    {panelType?.type === 'blocks' && <ShareBlocks key={panelType.link.id} org={org} audit={audit} link={panelType.link}
      writable={canWriteBlocks} close={() => setPanelType(undefined)} />}
    {panelType?.type === 'statistics' && <AuditLinkStatistics key={panelType.link.id} org={org} audit={audit} link={panelType.link}
      close={() => setPanelType(undefined)} />}
    </AuditDialog>}
  </section>
}

function localDate(value: string) {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function LinkEditor({ org, audit, token, link, defaultDays, maximumDays, close, saved, failed }: {
  org: string; audit: string; token?: string; link?: ShareLink; defaultDays: number; maximumDays?: number;
  close: () => void; saved: () => void; failed: (failure: unknown) => void
}) {
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [busy, setBusy] = useState(false)
  const [all, setAll] = useState(false)
  const [selection, setSelection] = useState<string[]>([])
  const [items, setItems] = useState<AuditMaterial[]>([])
  const [query, setQuery] = useState('')
  const [initialExpiry] = useState(() => localDate(link?.expiresAt ?? new Date(Date.now() + defaultDays * 86400000).toISOString()))
  useEffect(() => {
    if (link || !token) return
    let current = true
    auditRepositoryApi.scopeChoices(org, audit, token).then(result => { if (current) setItems(result) })
      .catch(failure => { if (current) setErrors({ form: [message(failure)] }) })
    return () => { current = false }
  }, [org, audit, link, token])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    const value = (key: string) => String(data.get(key) ?? '')
    const expires = new Date(value('expiresAt'))
    if (!Number.isFinite(expires.getTime()) || expires.getTime() <= Date.now()) {
      setErrors({ expiresAt: ['Choose an expiration date in the future.'] })
      return
    }
    const input: ShareSettings = {
      name: value('name'), publicTitle: value('publicTitle'), publicDescription: value('publicDescription'),
      expiresAt: expires.toISOString(),
      preview: data.has('preview'), download: data.has('download'), archive: data.has('archive'),
      downloadLimit: value('downloadLimit') ? Number(value('downloadLimit')) : null,
      allowedIps: value('allowedIps').split(/[,\n]+/).map(entry => entry.trim()).filter(Boolean),
      denialRedirect: value('denialRedirect').trim(),
    }
    setBusy(true)
    setErrors({})
    try {
      if (link) await api.edit(org, audit, link.id, input)
      else if (token) await api.create(org, audit, token, { ...input, password, auditPassword: value('auditPassword'),
        accountPassword: value('accountPassword'), wholeRepository: all, confirmWholeRepository: data.has('confirmAll'), materialIds: selection })
      saved()
    } catch (failure) {
      const details = failure instanceof ApiError ? failure.details as { errors?: Record<string, string[]> } | undefined : undefined
      setErrors(details?.errors ?? { form: [message(failure)] })
      if (failure instanceof ApiError && failure.status === 423) failed(failure)
    } finally { setBusy(false) }
  }
  const label = (name: string, title: string) => <label htmlFor={'audit-link-' + name} className="block text-sm font-medium">{tr(title)}</label>
  const fieldError = (name: string) => errors[name]?.map(text => <p key={text} className="mt-1 text-sm text-red-400">{tr(text)}</p>)
  return <form onSubmit={event => void submit(event)}>
    <fieldset disabled={busy} className="min-w-0 space-y-6">
      <section className={group} aria-label={tr('Recipient portal')}>
        <div className="flex items-center gap-1"><h3 className="font-semibold">{tr('Recipient portal')}</h3>
          <AuditHelp label="Recipient portal" hint="The internal name is for your team. The public name and description appear before the password." /></div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1">
            {label('name', 'Internal name')}
            <input id="audit-link-name" name="name" className={field} defaultValue={link?.name} placeholder={tr('e.g. Handover to the IT team')} required maxLength={160} aria-invalid={!!errors.name} />
            {fieldError('name')}
          </div>
          <div className="space-y-1">
            {label('publicTitle', 'Public audit name')}
            <input id="audit-link-publicTitle" name="publicTitle" className={field} defaultValue={link?.publicTitle} placeholder={tr('e.g. IT audit evidence')} required maxLength={160} aria-invalid={!!errors.publicTitle} />
            {fieldError('publicTitle')}
          </div>
        </div>
        <div className="space-y-1">
          {label('publicDescription', 'Public description')}
          <textarea id="audit-link-publicDescription" name="publicDescription" className={field} rows={3} defaultValue={link?.publicDescription} placeholder={tr('e.g. Materials for the December review.')} maxLength={2000} aria-invalid={!!errors.publicDescription} />
          {fieldError('publicDescription')}
        </div>
      </section>
      <section className={group} aria-label={tr('Access conditions')}>
        <div className="flex items-center gap-1"><h3 className="font-semibold">{tr('Access conditions')}</h3>
          <AuditHelp label="Access conditions" hint="Choose what the recipient can do and when the link expires. The download limit is optional." /></div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1">
            {label('expiresAt', 'Link expires')}
            <input id="audit-link-expiresAt" name="expiresAt" className={field} type="datetime-local" required defaultValue={initialExpiry}
              max={maximumDays ? localDate(new Date(Date.now() + maximumDays * 86400000).toISOString()) : undefined} aria-invalid={!!errors.expiresAt} />
            {maximumDays && <p className="text-xs text-ink-muted">{tr('Maximum link lifetime: {{days}} days.', { days: String(maximumDays) })}</p>}
            {fieldError('expiresAt')}
          </div>
          <div className="space-y-1">
            {label('downloadLimit', 'Download limit')}
            <input id="audit-link-downloadLimit" name="downloadLimit" className={field} type="number" min={1} max={100000} placeholder={tr('e.g. 10')} defaultValue={link?.downloadLimit ?? undefined} aria-invalid={!!errors.downloadLimit} />
            {fieldError('downloadLimit')}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-3 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="preview" defaultChecked={link?.preview ?? true} />{tr('Allow preview')}</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="download" defaultChecked={link?.download ?? false} />{tr('Allow file downloads')}</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="archive" defaultChecked={link?.archive ?? false} />{tr('Allow ZIP download')}</label>
        </div>
        {fieldError('permissions')}
        <details open={link?.allowedIps.length || link?.denialRedirect || errors.allowedIps || errors.denialRedirect ? true : undefined} className="border-t border-edge-subtle pt-3">
          <summary className="cursor-pointer py-1 text-sm text-ink-link">{tr('IP restrictions and denial redirect')}</summary>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="space-y-1">
              {label('allowedIps', 'Trusted IP addresses or CIDR ranges')}
              <textarea id="audit-link-allowedIps" name="allowedIps" className={field} rows={2} defaultValue={link?.allowedIps.join('\n')} placeholder={'192.0.2.10\n2001:db8::/32'} aria-invalid={!!errors.allowedIps} />
              <p className="text-xs text-ink-muted">{tr('Use one entry per line. Leave empty to allow any IP address.')}</p>
              {fieldError('allowedIps')}
            </div>
            <div className="space-y-1">
              {label('denialRedirect', 'Denial redirect')}
              <input id="audit-link-denialRedirect" name="denialRedirect" className={field} maxLength={300} defaultValue={link?.denialRedirect ?? ''} aria-invalid={!!errors.denialRedirect} />
              <p className="text-xs text-ink-muted">{tr('Optional. Use an administrator-approved URL or path. Leave empty to show the access denied page.')}</p>
              {fieldError('denialRedirect')}
            </div>
          </div>
        </details>
      </section>
      {!link && <>
        <section className={group} aria-label={tr('Shared items')}>
        <div className="flex items-center gap-1"><h3 className="font-semibold">{tr('Shared items')}</h3>
          <AuditHelp label="Shared items" hint="Choose individual files or folders. Selecting a folder includes its current contents." /></div>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={all} onChange={event => setAll(event.target.checked)} />{tr('Share entire repository')}</label>
        {all ? <label className="flex gap-2 text-sm"><input type="checkbox" name="confirmAll" required />{tr('I confirm sharing all current materials.')}</label> :
          <fieldset className="space-y-2">
            <legend className="text-sm">{tr('Choose files and folders')}</legend>
            <input type="search" className={field} aria-label={tr('Search materials')} placeholder={tr('e.g. report.pdf')} value={query} onChange={event => setQuery(event.target.value)} />
            <ul className="max-h-44 space-y-1 overflow-y-auto">
              {items.filter(item => item.name.toLowerCase().includes(query.toLowerCase())).map(item => <li key={item.id}>
                <label className="flex gap-2 break-all text-sm"><input type="checkbox" checked={selection.includes(item.id)} onChange={event => {
                  const checked = event.target.checked
                  setSelection(previous => checked ? [...previous, item.id] : previous.filter(id => id !== item.id))
                }} />{item.isFolder ? '↳ ' : ''}{item.name}</label>
              </li>)}
            </ul>
          </fieldset>}
        <p className="text-sm text-ink-muted">{tr('Future versions are excluded. Copies already downloaded remain accessible to their recipients.')}</p>
        </section>
        <section className={group} aria-label={tr('Passwords')}>
        <div className="flex items-center gap-1"><h3 className="font-semibold">{tr('Passwords')}</h3>
          <AuditHelp label="Passwords" hint="Use a unique link password of at least 20 characters. Your account and audit passwords confirm the operation." /></div>
        <label className="block space-y-1 text-sm">{tr('Link password')}<input name="linkPassword" className={field} type={shown ? 'text' : 'password'}
          value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" minLength={20} maxLength={1024} required /></label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={action} onClick={() => { setPassword(randomPassword(28, ['lowercase', 'uppercase', 'digits', 'symbols'], '')); setShown(true) }}>{tr('Generate password')}</button>
          <button type="button" className={action} aria-pressed={shown} onClick={() => setShown(value => !value)}>{tr(shown ? 'Hide password' : 'Show password')}</button>
          {password && shown && <button type="button" className={action} onClick={() => void copyText(password).catch(() => {})}>{tr('Copy password')}</button>}
        </div>
        <label className="block space-y-1 text-sm">{tr('Account password')}<input name="accountPassword" type="password" className={field} autoComplete="current-password" maxLength={1024} required /></label>
        <AuditPasswordFields setup={false} disabled={busy} />
        </section>
      </>}
      {Object.keys(errors).length > 0 && <div role="alert" className="rounded-lg border border-red-400/40 p-3 text-sm text-red-400">
        {errors.form ? fieldError('form') : tr('Check the highlighted link settings and try again.')}
      </div>}
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" className={action} onClick={close}>{tr('Cancel')}</button>
        <button type="submit" className={action} disabled={!link && !all && !selection.length}>{tr(busy ? 'Saving…' : 'Save')}</button>
      </div>
    </fieldset>
  </form>
}

function SharedScope({ org, audit, token, link, writable, changed, close }: {
  org: string; audit: string; token: string; link: ShareLink; writable: boolean; changed: () => void; close: () => void
}) {
  const [list, setList] = useState<Awaited<ReturnType<typeof api.scope>>>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [removing, setRemoving] = useState<{ id: string; name: string }>()
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    api.scope(org, audit, link.id, token).then(values => { if (active) setList(values) })
      .catch(failure => { if (active) setError(message(failure)) })
    return () => { active = false }
  }, [org, audit, link.id, token, revision])
  return <section className="space-y-4">
    <h3 className="break-words font-semibold">{link.name}</h3>
    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    <ul className="max-h-56 divide-y divide-edge-subtle overflow-y-auto">
      {list?.map(item => <li key={item.id} className="flex items-center justify-between gap-2 py-2">
        <span className="break-all text-sm">{item.name}</span>
        {writable && <AuditActions context={item.name} items={[
          { label: 'Remove', icon: Trash2, danger: true, run: () => { setError(''); setRemoving(item) } },
        ]} />}
      </li>)}
    </ul>
    {removing && <AuditDialog title={tr('Remove')} close={() => !busy && setRemoving(undefined)} size="compact">
      <p className="break-words text-sm">{tr('Remove “{{name}}” from the link scope?', { name: removing.name })}</p>
      {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className={action} disabled={busy} onClick={() => setRemoving(undefined)}>{tr('Cancel')}</button>
        <button type="button" className={action + ' text-red-400'} disabled={busy} onClick={() => {
          setBusy(true)
          setError('')
          void api.removeScope(org, audit, link.id, removing.id)
            .then(() => { setRemoving(undefined); setRevision(value => value + 1); changed() })
            .catch(failure => setError(message(failure)))
            .finally(() => setBusy(false))
        }}>{tr('Remove')}</button>
      </div>
    </AuditDialog>}
    <button type="button" className={action} onClick={close}>{tr('Close')}</button>
  </section>
}

function ChangeLinkPassword({ org, audit, link, close, saved }: { org: string; audit: string; link: ShareLink; close: () => void; saved: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    const read = (key: string) => String(data.get(key) ?? '')
    if (read('newPassword') !== read('confirm')) { setError(tr('Passwords do not match.')); return }
    setBusy(true)
    try {
      await api.action(org, audit, link.id, 'change-password', {
        previousPassword: read('previousPassword'), newPassword: read('newPassword'), accountPassword: read('accountPassword'),
      })
      saved()
    } catch (failure) { setError(message(failure)) }
    finally { form.reset(); setBusy(false) }
  }
  return <form className={panel} onSubmit={event => void submit(event)}>
    <fieldset disabled={busy} className="space-y-3">
      <legend className="mb-2 font-semibold">{tr('Change link password')}</legend>
      {([['accountPassword', 'Account password', 1], ['previousPassword', 'Current link password', 20],
        ['newPassword', 'New link password', 20], ['confirm', 'Confirm link password', 20]] as const).map(([name, label, min]) =>
        <label key={name} className="block text-sm">{tr(label)}<input name={name} type="password" className={field}
          autoComplete={name === 'confirm' || name === 'newPassword' ? 'new-password' : 'current-password'} minLength={min} maxLength={1024} required /></label>)}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <div className="flex gap-2"><button type="button" className={action} onClick={close}>{tr('Cancel')}</button>
        <button type="submit" className={action}>{tr(busy ? 'Saving…' : 'Save')}</button></div>
    </fieldset>
  </form>
}

function ShareBlocks({ org, audit, link, writable, close }: { org: string; audit: string; link: ShareLink; writable: boolean; close: () => void }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof api.blocks>>>()
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    api.blocks(org, audit, link.id, page).then(data => { if (alive) setResult(data) })
      .catch(failure => { if (alive) setError(message(failure)) })
    return () => { alive = false }
  }, [org, audit, link.id, page, revision])
  const actionOnIp = async (data: Parameters<typeof api.block>[3]) => {
    if (busy) return
    setBusy(true)
    setError('')
    try { await api.block(org, audit, link.id, data); setRevision(value => value + 1) }
    catch (failure) { setError(message(failure)) }
    finally { setBusy(false) }
  }
  return <section className={panel}>
    <h3 className="font-semibold">{tr('IP blocks')} · {link.name}</h3>
    {writable && <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      void actionOnIp({ address: String(form.get('address') ?? ''), minutes: Number(form.get('minutes')), permanent: form.has('permanent') })
    }}>
      <label className="text-sm">{tr('IP address')}<input className={field} name="address" required maxLength={64} /></label>
      <label className="text-sm">{tr('Minutes')}<input className={field} name="minutes" type="number" defaultValue={30} min={1} max={10080} required /></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" name="permanent" />{tr('Permanent block')}</label>
      <button type="submit" className={action} disabled={busy}>{tr('Block or extend')}</button>
    </form>}
    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    {result?.items.length === 0 && <p className="text-sm text-ink-muted">{tr('No IP blocks.')}</p>}
    <ul className="divide-y divide-edge-subtle">
      {result?.items.map(block => <li key={block.address} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
        <div>
          <p className="font-medium">{block.address}</p>
          <p className="text-xs text-ink-muted">{block.permanent ? tr('Permanent block')
            : block.blockedUntil ? new Date(block.blockedUntil).toLocaleString(locale()) : tr('No active block')}
            {' · '}{tr('Failed attempts')} {block.failures} {' · '}{tr(block.reason === 'manual' ? 'Manual block' : 'Incorrect passwords')}</p>
        </div>
        {writable && <AuditActions context={block.address} items={[
          { label: 'Unblock', icon: Unlock, disabled: busy, run: () => void actionOnIp({ address: block.address, unblock: true }) },
        ]} />}
      </li>)}
    </ul>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={action} onClick={close}>{tr('Close')}</button>
      {page > 1 && <button type="button" className={action} onClick={() => setPage(current => current - 1)}>{tr('Previous')}</button>}
      {result?.more && <button type="button" className={action} onClick={() => setPage(current => current + 1)}>{tr('Next')}</button>}
    </div>
  </section>
}
