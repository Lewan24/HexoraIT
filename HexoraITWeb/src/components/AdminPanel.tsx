import NotificationSettings from './NotificationSettings'
import { contextItem } from './ui/contextItems'
import AdminDialog from './AdminDialog'
import IpInventory from './IpInventory'
import AuditLog from './AuditLog'
import { tr, useLocale } from '../i18n'
import { useState, useEffect } from 'react'
import { Users, Globe, Bell, Loader2, Ban, KeyRound, ShieldCheck, Plus, Mail, Pencil } from 'lucide-react'
import { adminApi, emailSettingsApi } from '../api/resources'
import type { GlobalEmailSettings } from '../api/resources'
import type { AdminUser, SystemRole } from '../api/types'
import { useAuth } from '../context/useAuth'
import { ApiError } from '../api/http'

function UserManagement() {
  useLocale()
    const { user: currentUser, logout, updateProfile } = useAuth()
    const [edit, setEdit] = useState<{ target: AdminUser; displayName: string; email: string }>()
    const [notice, setNotice] = useState('')
    const [filter, setFilter] = useState('')
    const [users, setUsers] = useState<AdminUser[] | null>(null)
    const [busyUserId, setBusyUserId] = useState<string | null>(null)
    const [resetTarget, setResetTarget] = useState<AdminUser | null>(null)
    const [newPassword, setNewPassword] = useState('')
    const [error, setError] = useState<string | null>(null)
    const [pending, setPending] = useState<{ user: AdminUser; role?: SystemRole }>()
    const [createOpen, setCreateOpen] = useState(false)

    const [createForm, setCreateForm] = useState({
        email: '',
        displayName: '',
        password: '',
        systemRole: 'User' as SystemRole
    })

    useEffect(() => {
        adminApi.getUsers().then(setUsers).catch(() => { setUsers([]); setError(tr("Failed to load users")) })
    }, [])

    const submitCreate = async () => {
        if (
            createForm.email === '' ||
            createForm.displayName === '' ||
            createForm.password.length < 15
        )
            return

        setBusyUserId("creating")
        setError(null)

        try {
            const created = await adminApi.createUser(
                createForm.email,
                createForm.displayName,
                createForm.password,
                createForm.systemRole
            )

            setUsers(prev =>
                [...(prev ?? []), created].sort((a, b) =>
                    a.email.localeCompare(b.email)
                )
            )

            setCreateOpen(false)

            setCreateForm({
                email: '',
                displayName: '',
                password: '',
                systemRole: 'User'
            })
        } catch (err) {
            setError(err instanceof ApiError ? err.message : tr("Failed to create user"))
        } finally {
            setBusyUserId(null)
        }
    }

    const toggleBlocked = async (u: AdminUser) => {
        setBusyUserId(u.id)
        setError(null)
        try {
            await adminApi.setBlocked(u.id, !u.isBlocked)
            setPending(undefined)
            setUsers(prev => prev?.map(x => x.id === u.id ? { ...x, isBlocked: !x.isBlocked } : x) ?? null)
        } catch (err) {
            setError(err instanceof ApiError ? err.message : tr("Failed to update user"))
        } finally {
            setBusyUserId(null)
        }
    }

    const changeRole = async (u: AdminUser, role: SystemRole) => {
        setBusyUserId(u.id)
        setError(null)
        try {
            await adminApi.setRole(u.id, role)
            setPending(undefined)
            setUsers(prev => prev?.map(x => x.id === u.id ? { ...x, systemRole: role } : x) ?? null)
        } catch (err) {
            setError(err instanceof ApiError ? err.message : tr("Failed to update role"))
        } finally {
            setBusyUserId(null)
        }
    }

    const submitReset = async () => {
        if (!resetTarget || newPassword.length < 15) return
        setBusyUserId(resetTarget.id)
        setError(null)
        try {
            await adminApi.resetPassword(resetTarget.id, newPassword)
            setResetTarget(null)
            setNewPassword('')
        } catch (err) {
            setError(err instanceof ApiError ? err.message : tr("Failed to reset password"))
        } finally {
            setBusyUserId(null)
        }
    }

    const emailChanged = !!edit && edit.email.trim().toLowerCase() !== edit.target.email.toLowerCase()
    const saveEdit = async () => {
        if (!edit || busyUserId || !edit.displayName.trim() || !edit.email.trim()) return
        const { target } = edit
        setBusyUserId(target.id)
        setError(null)
        try {
            const name = edit.displayName.trim()
            const self = target.id === currentUser?.id
            let updated: AdminUser
            if (self && !emailChanged) {
                await updateProfile(name)
                updated = { ...target, displayName: name }
            } else {
                updated = await adminApi.updateUser(target.id, name, edit.email.trim())
            }
            setUsers(previous => previous?.map(u => u.id === updated.id ? updated : u) ?? null)
            setEdit(undefined)
            setNotice(tr('User details saved'))
            if (self && emailChanged) logout()
        } catch (err) {
            setError(err instanceof ApiError ? tr(err.message) : tr('Failed to update user'))
        } finally { setBusyUserId(null) }
    }

    const closeDialog = () => {
        if (busyUserId) return
        setCreateOpen(false)
        setPending(undefined)
        setEdit(undefined)
        setResetTarget(null)
        setError(null)
        setNewPassword('')
        setCreateForm(f => ({ ...f, password: '' }))
    }

    if (!users) {
        return <div className="p-6 flex items-center justify-center h-64"><Loader2 size={20} className="animate-spin text-ink-muted" /></div>
    }

    const visible = users.filter(u => [u.email, u.displayName, u.systemRole].some(v => v.toLowerCase().includes(filter.trim().toLowerCase())))
    return (
        <div className="space-y-4">
            <div className="audit-hero rounded-2xl border border-blue-500/20 p-5 flex flex-wrap gap-4 justify-between items-center">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-ink-primary"><ShieldCheck size={18} className="text-blue-400" />{tr("User management")}</h2>
                <input type="search" aria-label={tr('Search users')} placeholder={tr('Search users')} className="bg-navy-900 border border-edge-default rounded-xl px-4 py-2 text-sm w-full sm:w-72" value={filter} onChange={e => setFilter(e.target.value)}/>
            </div>

            <div className="bg-navy-800 border border-edge-subtle rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-edge-subtle flex flex-row justify-between">
                    <div>
                        <h3 className="text-sm font-semibold text-ink-primary">{tr("Users")}</h3>
                        <p className="text-[11px] text-ink-muted mt-0.5">{visible.length} / {users.length}  {tr("accounts")}</p>
                    </div>

                    <div>
                        <button
                            onClick={() => { setError(null); setCreateOpen(true) }}
                            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors"
                        >
                            <Plus size={14} />
                             {tr("Add User")} </button>
                    </div>
                </div>
                
                {notice && <p role="status" className="px-5 pt-3 text-sm text-ink-link">{notice}</p>}
                {error && !edit && !createOpen && !pending && !resetTarget && <p className="px-5 pt-3 text-xs text-red-400">{error}</p>}
                <div className="divide-y divide-edge-subtle">
                    {visible.map(u => {
                        const isSelf = u.id === currentUser?.id
                        const busy = busyUserId === u.id
                        return (
                            <div key={u.id} {...contextItem("users", u.id, u.displayName, { link: false })} className="flex items-center gap-3 px-5 py-4 flex-wrap hover:bg-navy-700/40">
                                <div className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-500/30 text-blue-400 flex items-center justify-center text-xs font-semibold flex-shrink-0">
                                    {u.displayName.slice(0, 2).toUpperCase()}
                                </div>
                                <div className="flex-1 min-w-36">
                                    <p className="text-xs font-medium text-ink-primary truncate">{u.displayName}{isSelf ? tr(" (you)") : ''}</p>
                                    <p className="text-xs text-ink-muted truncate">{u.email}</p>
                                </div>
                                <select value={u.systemRole} disabled={isSelf || busy || u.systemRole === 'Client'}
                                    onChange={e => { setError(null); setPending({ user: u, role: e.target.value as SystemRole }) }}
                                    className="px-2 py-1 rounded-lg bg-navy-700 border border-edge-default text-ink-primary text-[11px] disabled:opacity-50">
                                    {u.systemRole === 'Client' && <option value={"Client"}>{tr('Client')}</option>}
                                      <option value="User">{tr("User")}</option>
                                    <option value="Admin">{tr("Admin")}</option>
                                </select>
                                {u.isBlocked && <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-red-500/15 text-red-400 border border-red-500/30 flex-shrink-0">{tr("Blocked")}</span>}
                                <button className="audit-button" data-context-action={tr('Edit user')} disabled={busy}
                                    onClick={() => {setError(null); setNotice(''); setEdit({target: u, displayName: u.displayName, email: u.email})}}>
                                    <Pencil size={14}/>{tr('Edit')}
                                </button>
                                <button data-context-action={tr("Reset password")} onClick={() => { setError(null); setResetTarget(u) }} disabled={busy}
                                    className="p-1.5 rounded-md text-ink-muted hover:text-blue-400 hover:bg-navy-700 transition-colors disabled:opacity-40" title={tr("Reset password")}>
                                    <KeyRound size={13} />
                                </button>
                                <button data-context-action={tr(u.isBlocked ? "Unblock" : "Block")} onClick={() => { setError(null); setPending({ user: u }) }} disabled={isSelf || busy}
                                    className={`p-1.5 rounded-md transition-colors disabled:opacity-40 ${u.isBlocked ? 'text-green-400 hover:bg-navy-700' : 'text-ink-muted hover:text-red-400 hover:bg-navy-700'}`}
                                    title={u.isBlocked ? tr("Unblock") : tr("Block")}>
                                    {busy ? <Loader2 size={13} className="animate-spin" /> : <Ban size={13} />}
                                </button>
                            </div>
                        )
                    })}
                </div>
            </div>

            {edit && <AdminDialog title={tr('Edit user')} busy={!!busyUserId} close={closeDialog} error={error}>
                <form className="space-y-4" onSubmit={e => {e.preventDefault(); void saveEdit()}}>
                    <p className="text-sm text-ink-secondary wrap-anywhere">{edit.target.displayName} · {edit.target.email}</p>
                    <label className="grid gap-2">{tr('Display name')}
                        <input required maxLength={200} disabled={!!busyUserId} value={edit.displayName} autoComplete="off"
                            onChange={e => setEdit({...edit, displayName: e.target.value})}
                            className="w-full rounded-lg border border-edge-default bg-navy-900 px-3 py-2"/>
                    </label>
                    <label className="grid gap-2">{tr('Email')}
                        <input type="email" required maxLength={256} disabled={!!busyUserId} value={edit.email} autoComplete="off"
                            onChange={e => setEdit({...edit, email: e.target.value})}
                            className="w-full rounded-lg border border-edge-default bg-navy-900 px-3 py-2"/>
                    </label>
                    {emailChanged && <p role="status" className="text-sm text-ink-secondary bg-navy-700 p-3 rounded-lg">{tr('Changing the email signs this user out and invalidates previous password reset links. Use the new address to sign in.')}</p>}
                    <div className="flex flex-wrap gap-2 justify-end">
                        <button type="button" className="audit-button" onClick={closeDialog}>{tr('Cancel')}</button>
                        <button type="submit" className="rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-2 text-sm text-white disabled:opacity-50"
                            disabled={!!busyUserId || !edit.displayName.trim() || (!emailChanged && edit.displayName.trim() === edit.target.displayName)}>
                            {tr('Save changes')}
                        </button>
                    </div>
                </form>
            </AdminDialog>}
            {pending && (
                <AdminDialog title={tr(pending.role ? 'Role' : pending.user.isBlocked ? 'Unblock' : 'Block')} busy={!!busyUserId} close={closeDialog} error={error}>
                    <p className="break-all">{pending.user.displayName} · {pending.user.email}</p>
                    {pending.role && <p className="text-blue-400">{tr(pending.user.systemRole)} → {tr(pending.role)}</p>}
                    <div className="flex justify-end gap-3">
                        <button className="audit-button" onClick={closeDialog}>{tr('Cancel')}</button>
                        <button className="rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs text-white" disabled={!!busyUserId}
                            onClick={() => pending.role ? changeRole(pending.user, pending.role) : toggleBlocked(pending.user)}>{tr('Confirm')}</button>
                    </div>
                </AdminDialog>
            )}

            {resetTarget && (
                <AdminDialog title={tr('Reset Password')} busy={!!busyUserId} close={closeDialog} error={error}>
                        <p className="text-xs text-ink-muted mb-4">{tr("Set a new password for")} {resetTarget.email}{tr(". They'll need to use it on their next sign-in.")}</p>
                        <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder={tr("At least 15 characters")} minLength={15} maxLength={200}
                            className="w-full px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-ink-primary text-sm placeholder:text-ink-muted focus:outline-none focus:border-blue-500 mb-4" />
                        <div className="flex gap-2">
                            <button onClick={closeDialog} className="flex-1 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs border border-edge-default transition-colors">{tr("Cancel")}</button>
                            <button onClick={submitReset} disabled={newPassword.length < 15 || busyUserId === resetTarget.id}
                                className="flex-1 py-2 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-xs font-medium transition-colors disabled:opacity-50">
                                {busyUserId === resetTarget.id ? tr("Saving…") : tr("Set Password")}
                            </button>
                        </div>
                </AdminDialog>
            )}

            {createOpen && (
                <AdminDialog title={tr('Create User')} busy={!!busyUserId} close={closeDialog} error={error}>
                        <div className="space-y-3">

                            <input
                                placeholder={tr("Display name")}
                                value={createForm.displayName}
                                onChange={e =>
                                    setCreateForm(f => ({
                                        ...f,
                                        displayName: e.target.value
                                    }))
                                }
                                className="w-full px-3 py-2 rounded-lg bg-navy-700 border border-edge-default"
                            />

                            <input
                                placeholder={tr("Email")}
                                type="email"
                                value={createForm.email}
                                onChange={e =>
                                    setCreateForm(f => ({
                                        ...f,
                                        email: e.target.value
                                    }))
                                }
                                className="w-full px-3 py-2 rounded-lg bg-navy-700 border border-edge-default"
                            />

                            <input
                                placeholder={tr("Password")}
                                type="password"
                                minLength={15}
                                maxLength={200}
                                value={createForm.password}
                                onChange={e =>
                                    setCreateForm(f => ({
                                        ...f,
                                        password: e.target.value
                                    }))
                                }
                                className="w-full px-3 py-2 rounded-lg bg-navy-700 border border-edge-default"
                            />

                            <select
                                value={createForm.systemRole}
                                onChange={e =>
                                    setCreateForm(f => ({
                                        ...f,
                                        systemRole: e.target.value as SystemRole
                                    }))
                                }
                                className="w-full px-3 py-2 rounded-lg bg-navy-700 border border-edge-default"
                            >
                                <option value="User">{tr("User")}</option>
                                <option value="Admin">{tr("Admin")}</option>
                            </select>

                        </div>

                        <div className="flex gap-2 mt-5">

                            <button
                                onClick={closeDialog}
                                className="flex-1 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 border border-edge-default"
                            >
                                 {tr("Cancel")} </button>

                            <button
                                onClick={submitCreate}
                                disabled={
                                    !!busyUserId || !createForm.email ||
                                    !createForm.displayName ||
                                    createForm.password.length < 15
                                }
                                className="flex-1 py-2 rounded-lg bg-blue-500 hover:bg-blue-400 text-white disabled:opacity-50"
                            >
                                 {tr("Create")} </button>

                        </div>

                </AdminDialog>
            )}
        </div>
    )
}

function EmailConfiguration() {
  useLocale()
  const [settings, setSettings] = useState<GlobalEmailSettings | null>(null)
  const [dirty, setDirty] = useState(false)
  const [password, setPassword] = useState('')
  const [recipient, setRecipient] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { emailSettingsApi.getGlobal().then(setSettings).catch(() => setStatus(tr('Failed to load email settings'))) }, [])
  if (!settings) return <div className="p-8">{status || <Loader2 className="animate-spin" size={20} />}</div>
  const field = (key: keyof GlobalEmailSettings, value: string | number | boolean) => setSettings(s => s ? { ...s, [key]: value } : s)
  const gmail = /^(?:smtp:\/\/)?smtp\.gmail\.com\.?(?::\d+)?\/?$/i.test(settings.host.trim())
  const save = async () => {
    setBusy(true); setStatus('')
    try { setSettings(await emailSettingsApi.updateGlobal({ ...settings, password: password || undefined })); setDirty(false); setPassword(''); setStatus(tr('Email settings saved')) }
    catch (error) { setStatus(error instanceof ApiError ? tr(error.message) : tr('Failed to save email settings')) } finally { setBusy(false) }
  }
  const test = async () => {
    setBusy(true); setStatus('')
    try { await emailSettingsApi.test(recipient); setStatus(tr('Test email sent')) }
    catch (error) { setStatus(error instanceof ApiError ? tr(error.message) : tr('Failed to send test email')) } finally { setBusy(false) }
  }
  return <div className="space-y-5 max-w-5xl mx-auto">
    <fieldset disabled={busy} className="min-w-0 bg-navy-800 border border-edge-subtle rounded-2xl divide-y divide-edge-subtle"
      onChange={() => { setDirty(true); setStatus('') }}>
      <div className="flex items-center flex-wrap gap-4 justify-between p-5">
        <div className="flex-1 min-w-[180px]">
          <h2 className="text-lg font-semibold flex items-center gap-2"><Mail size={18} className="text-ink-link"/>{tr('Email service')}</h2>
          <p className="text-sm text-ink-secondary mt-1">{tr('Configure the global SMTP service. The password is encrypted and never returned by the API.')}</p>
        </div>
        <label className="flex gap-2 items-center text-sm font-medium cursor-pointer">
          <input type="checkbox" role="switch" checked={settings.enabled} onChange={e => field('enabled', e.target.checked)} className="size-4 accent-blue-600"/>{tr('Enable email service')}
        </label>
      </div>
      <section className="p-5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <h3 className="sm:col-span-2 font-semibold">{tr('SMTP connection')}</h3>
      <label className="grid gap-2 text-sm text-ink-secondary">{tr('SMTP host')}<input aria-label={tr('SMTP host')} placeholder={tr('SMTP host')} value={settings.host} onChange={e => field('host', e.target.value)} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /></label>
      <label className="grid gap-2 text-sm text-ink-secondary">{tr('SMTP port')}<input aria-label={tr('SMTP port')} type="number" min={1} max={65535} value={settings.port} onChange={e => field('port', Number(e.target.value))} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /></label>
        <div className="sm:col-span-2 text-sm text-ink-secondary">
          {settings.port === 465 || gmail
            ? <p>{settings.port === 465 ? tr('Port 465 uses TLS from the start.') : tr('Gmail requires STARTTLS on this port.')}</p>
            : <label className="flex items-center gap-2"><input type="checkbox" checked={settings.useTls} onChange={e => field('useTls', e.target.checked)} />{tr('Use TLS')} (STARTTLS)</label>}
        </div>
      </section>
      <section className="p-5 grid gap-4 sm:grid-cols-2">
        <h3 className="sm:col-span-2 font-semibold">{tr('Authentication')}</h3>
      <label className="grid gap-2 text-sm text-ink-secondary">{tr('Username')}<input aria-label={tr('Username')} placeholder={tr('Username')} value={settings.username} onChange={e => field('username', e.target.value)} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /></label>
      <label className="grid gap-2 text-sm text-ink-secondary">{tr('SMTP password')}<input aria-label={tr('SMTP password')} type="password" autoComplete="new-password" placeholder={settings.hasPassword ? tr('Password is configured') : tr('SMTP password')} value={password} onChange={e => setPassword(e.target.value)} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /></label>
        {gmail && <p className="sm:col-span-2 text-sm text-ink-secondary">{tr('Enter the full Gmail address and Google app password.')}</p>}
      </section>
      <section className="p-5 grid gap-4 sm:grid-cols-2">
        <h3 className="sm:col-span-2 font-semibold">{tr('Sender details')}</h3>
      <label className="grid gap-2 text-sm text-ink-secondary">{tr('From name')}<input aria-label={tr('From name')} placeholder={tr('From name')} value={settings.fromName} onChange={e => field('fromName', e.target.value)} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /></label>
      <label className="grid gap-2 text-sm text-ink-secondary">{tr('From address')}<input aria-label={tr('From address')} type="email" placeholder={tr('From address')} value={settings.fromAddress} onChange={e => field('fromAddress', e.target.value)} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /></label>
      </section>
      <div className="flex flex-wrap gap-3 justify-between items-center p-5">
        <p role="status" className="text-sm text-ink-secondary">{dirty && (status || tr('Save changes before sending a test email.'))}</p>
        <button onClick={save} disabled={busy || !dirty} className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium disabled:opacity-50">{tr('Save changes')}</button>
      </div>
    </fieldset>
    <section className="bg-navy-800 rounded-2xl border border-edge-subtle p-5 space-y-3">
      <h3 className="font-semibold">{tr('Send a test email')}</h3>
      <div className="flex flex-wrap gap-3">
        <input type="email" placeholder={tr('Test recipient')} aria-label={tr('Test recipient')} value={recipient} onChange={e => setRecipient(e.target.value)} className="min-w-0 flex-auto px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" />
        <button onClick={test} disabled={busy || dirty || !settings.enabled || !recipient.trim()} className="audit-button">{tr('Send test')}</button>
      </div>
      {!dirty && <p role="status" className="text-sm text-ink-secondary">{status || (!settings.enabled && tr('Enable email service'))}</p>}
    </section>
  </div>
}

export default function AdminPanel() {
  useLocale()
  const [section, setSection] = useWorkspaceParam('section')
  const [includeTrusted, setIncludeTrusted] = useState(false)
  const [inventoryIp, setInventoryIp] = useState('')
  const tab = section === 'notifications' || section === 'ips' || section === 'audit' || section === 'email' ? section : 'users'
  return <div>
    <div className="mb-6"><h1 className="workspace-title">{tr('Administration')}</h1><p className="mt-1 text-sm text-ink-muted">{tr('Manage access and investigate security activity.')}</p></div>
    <div className="mb-6 flex flex-wrap gap-1 border-b border-edge-default" role="tablist" aria-label={tr('Administration')}>
      {(['users', 'audit', 'ips', 'email', 'notifications'] as const).map(value => {
        const Icon = { users: Users, audit: ShieldCheck, ips: Globe, email: Mail, notifications: Bell }[value]
        return <button key={value} id={`tab-${value}`} aria-controls={`panel-${value}`} role="tab" aria-selected={tab === value} onClick={() => { setInventoryIp(''); setSection(value === 'users' ? null : value) }} className={`flex gap-2 items-center justify-center border-b-2 px-3 py-3 text-sm font-medium transition-colors hover:bg-navy-700 ${tab === value ? 'border-blue-500 text-ink-link bg-blue-500/10' : 'border-transparent text-ink-secondary hover:text-ink-primary'}`}><Icon size={16}/>{tr(value === 'notifications' ? 'Notifications' : value === 'ips' ? 'IP inventory' : value === 'users' ? 'Users' : value === 'audit' ? 'Security audit' : 'Email service')}</button>
      })}
    </div>
    <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>{tab === 'notifications' ? <NotificationSettings /> : tab === 'ips' ? <IpInventory includeTrusted={includeTrusted} setIncludeTrusted={setIncludeTrusted} initialIp={inventoryIp} /> : tab === 'audit' ? <AuditLog includeTrusted={includeTrusted} setIncludeTrusted={setIncludeTrusted} openIp={ip => { setInventoryIp(ip); setSection('ips') }} /> : tab === 'email' ? <EmailConfiguration /> : <UserManagement />}</div>
  </div>
}
import { useWorkspaceParam } from '../lib/workspaceHistory'
