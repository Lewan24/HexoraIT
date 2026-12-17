import NotificationSettings from './NotificationSettings'
import { contextItem } from './ui/contextItems'
import AdminDialog from './AdminDialog'
import IpInventory from './IpInventory'
import AuditLog from './AuditLog'
import { tr, useLocale } from '../i18n'
import { useState, useEffect } from 'react'
import { Users, Globe, Bell, Loader2, Ban, KeyRound, ShieldCheck, Plus, Mail } from 'lucide-react'
import { adminApi, emailSettingsApi } from '../api/resources'
import type { GlobalEmailSettings } from '../api/resources'
import type { AdminUser, SystemRole } from '../api/types'
import { useAuth } from '../context/useAuth'
import { ApiError } from '../api/http'

function UserManagement() {
  useLocale()
    const { user: currentUser } = useAuth()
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

    const closeDialog = () => {
        if (busyUserId) return
        setCreateOpen(false)
        setPending(undefined)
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
                
                {error && !createOpen && !pending && !resetTarget && <p className="px-5 pt-3 text-xs text-red-400">{error}</p>}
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
  return <div className="space-y-4">
    <div className="audit-hero rounded-2xl border border-blue-500/20 p-5"><h2 className="text-lg font-semibold flex items-center gap-2"><Mail size={18} className="text-blue-400" />{tr('Email service')}</h2><p className="text-xs text-ink-muted mt-1">{tr('Configure the global SMTP service. The password is encrypted and never returned by the API.')}</p></div>
    <div className="bg-navy-800 border border-edge-subtle rounded-xl p-5 grid gap-4">
      <fieldset disabled={busy} className="grid sm:grid-cols-2 gap-4 min-w-0" onChange={() => { setDirty(true); setStatus('') }}>
      <label className="sm:col-span-2 text-xs flex items-center gap-2"><input type="checkbox" checked={settings.enabled} onChange={e => field('enabled', e.target.checked)} />{tr('Enable email service')}</label>
      <label className="grid gap-2 text-xs text-ink-secondary">{tr('SMTP host')}<input aria-label={tr('SMTP host')} placeholder={tr('SMTP host')} value={settings.host} onChange={e => field('host', e.target.value)} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /></label>
      <label className="grid gap-2 text-xs text-ink-secondary">{tr('SMTP port')}<input aria-label={tr('SMTP port')} type="number" min={1} max={65535} value={settings.port} onChange={e => field('port', Number(e.target.value))} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /></label>
      <label className="grid gap-2 text-xs text-ink-secondary">{tr('Username')}<input aria-label={tr('Username')} placeholder={tr('Username')} value={settings.username} onChange={e => field('username', e.target.value)} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /></label>
      <label className="grid gap-2 text-xs text-ink-secondary">{tr('SMTP password')}<input aria-label={tr('SMTP password')} type="password" placeholder={settings.hasPassword ? tr('Password is configured') : tr('SMTP password')} value={password} onChange={e => setPassword(e.target.value)} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /></label>
      <label className="grid gap-2 text-xs text-ink-secondary">{tr('From address')}<input aria-label={tr('From address')} type="email" placeholder={tr('From address')} value={settings.fromAddress} onChange={e => field('fromAddress', e.target.value)} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /></label>
      <label className="grid gap-2 text-xs text-ink-secondary">{tr('From name')}<input aria-label={tr('From name')} placeholder={tr('From name')} value={settings.fromName} onChange={e => field('fromName', e.target.value)} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /></label>
      {settings.port === 465 || gmail
        ? <p className="text-xs self-center text-ink-secondary">{settings.port === 465
            ? tr('Port 465 uses TLS from the start.')
            : tr('Gmail requires STARTTLS on this port.')}</p>
        : <label className="text-xs flex items-center gap-2"><input type="checkbox" checked={settings.useTls} onChange={e => field('useTls', e.target.checked)} />{tr('Use TLS')}</label>}
      <button onClick={save} disabled={busy} className="px-4 py-2 rounded-lg bg-blue-500 text-white text-xs disabled:opacity-50">{tr('Save')}</button>
      {gmail && <p className="sm:col-span-2 text-xs text-ink-muted">{tr('Enter the full Gmail address and Google app password.')}</p>}
      </fieldset>
      <div className="border-t border-edge-subtle pt-3 flex flex-wrap gap-2"><input type="email" placeholder={tr('Test recipient')} value={recipient} onChange={e => setRecipient(e.target.value)} className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm" /><button onClick={test} disabled={busy || dirty || !recipient} className="px-4 py-2 rounded-lg border border-edge-default text-xs disabled:opacity-50">{tr('Send test')}</button></div>
      <p role="status" className="text-xs text-ink-muted empty:hidden">{status || (dirty && tr('Save changes before sending a test email.'))}</p>
    </div>
  </div>
}

export default function AdminPanel() {
  useLocale()
  const [section, setSection] = useWorkspaceParam('section')
  const [inventoryIp, setInventoryIp] = useState('')
  const tab = section === 'notifications' || section === 'ips' || section === 'audit' || section === 'email' ? section : 'users'
  return <div>
    <div className="mb-6"><h1 className="workspace-title">{tr('Administration')}</h1><p className="mt-1 text-sm text-ink-muted">{tr('Manage access and investigate security activity.')}</p></div>
    <div className="mb-6 grid grid-cols-2 lg:grid-cols-5 gap-1 rounded-xl border border-edge-subtle bg-navy-800 p-1" role="tablist" aria-label={tr('Administration')}>
      {(['users', 'audit', 'ips', 'email', 'notifications'] as const).map(value => {
        const Icon = { users: Users, audit: ShieldCheck, ips: Globe, email: Mail, notifications: Bell }[value]
        return <button key={value} id={`tab-${value}`} aria-controls={`panel-${value}`} role="tab" aria-selected={tab === value} onClick={() => { setInventoryIp(''); setSection(value === 'users' ? null : value) }} className={`flex gap-2 items-center justify-center rounded-lg px-2 py-3 text-xs font-medium transition-colors hover:bg-navy-700 ${tab === value ? 'bg-blue-500/15 text-blue-400 shadow-sm' : 'text-ink-muted hover:text-ink-primary'}`}><Icon size={16}/>{tr(value === 'notifications' ? 'Notifications' : value === 'ips' ? 'IP inventory' : value === 'users' ? 'Users' : value === 'audit' ? 'Security audit' : 'Email service')}</button>
      })}
    </div>
    <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>{tab === 'notifications' ? <NotificationSettings /> : tab === 'ips' ? <IpInventory initialIp={inventoryIp} /> : tab === 'audit' ? <AuditLog openIp={ip => { setInventoryIp(ip); setSection('ips') }} /> : tab === 'email' ? <EmailConfiguration /> : <UserManagement />}</div>
  </div>
}
import { useWorkspaceParam } from '../lib/workspaceHistory'
