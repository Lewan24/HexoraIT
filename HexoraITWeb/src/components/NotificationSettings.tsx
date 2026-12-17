import { useEffect, useState } from 'react'
import { Bell, FilePenLine, RotateCcw, ShieldAlert } from 'lucide-react'
import { emailSettingsApi, type NotificationPolicy, type OrganizationNotificationSettings, type MailTemplate } from '../api/resources'
import { tr, useLocale } from '../i18n'
import AdminDialog from './AdminDialog'
import { config } from '../../config'

const labels: Record<string, string> = {
  client_task_created: 'Tasks created by clients', client_task_updated: 'Client report edited',
  task_created: 'New internal task', task_status_changed: 'Task status changed', task_due: 'Upcoming task deadline',
  incident_created: 'New incidents', incident_status_changed: 'Incident status changed',
  asset_unavailable: 'Asset marked offline or damaged', plan_due: 'Upcoming plan deadline',
  archive_reauthentication_failed: 'Failed archive authorization',
  project_created: 'New project', role_membership_changed: 'Role and membership changes',
  license_expiring: 'License expiry alerts', contract_expiring: 'Contracts ending soon',
  warranty_expiring: 'Warranties ending soon', article_review: 'Upcoming article review',
  authentication_failed: 'Failed login', ip_banned: 'Manual or automatic IP ban', security_probe_detected: 'Suspicious server request',
}
const audiences: Record<string, string> = {
  off: 'Disabled', admins: 'System administrators', managers: 'Owners and administrators',
  owners: 'Owners', caretakers: 'All caretakers', team: 'Staff with access',
}
const security = ['authentication_failed', 'ip_banned', 'security_probe_detected', 'archive_reauthentication_failed']
const input = 'min-w-0 w-full rounded-xl border border-edge-default bg-navy-900 p-2.5 text-xs text-ink-primary disabled:opacity-60'
const primary = 'bg-blue-600 hover:bg-blue-500 rounded-xl px-4 py-2.5 text-xs font-medium text-white disabled:opacity-50'

function TemplateEditor({ event, policy, close, apply }: {
  event: string; policy: NotificationPolicy; close: () => void; apply: (template?: MailTemplate) => void
}) {
  const preset = policy.presets[event]!
  const [draft, setDraft] = useState(policy.templates[event] ?? preset)
  const [focused, focus] = useState<'body' | 'subject'>('body')
  const samples: Record<string, string> = {
    subject: tr(labels[event]!), message: tr('Sample event details'), organization: 'HexoraIT',
    time: '2026-12-17 10:30:00', ...(security.includes(event) ? { ip: '192.0.2.14', account: 'user@example.test' } : {}),
  }
  const preview = (value: string) => value.replace(/\{(\w+)\}/g, (original, key) => samples[key] ?? original)
  const valid = draft.subject.trim() && draft.body.trim() && !/[{}]/.test(preview(draft.subject + draft.body))
  return <AdminDialog title={tr(labels[event]!)} close={close} busy={false}>
    <label className="grid gap-2">{tr('Subject')}
      <input maxLength={200} value={draft.subject} onFocus={() => focus('subject')} className={input} onChange={e => setDraft({ ...draft, subject: e.target.value })}/>
    </label>
    <label className="grid gap-2">{tr('Message body')}
      <textarea rows={5} maxLength={8000} value={draft.body} onFocus={() => focus('body')} className={input} onChange={e => setDraft({ ...draft, body: e.target.value })}/>
    </label>
    <div className="flex flex-wrap gap-2">{Object.keys(samples).map(key => {
      const token = '{' + key + '}'
      return <button key={key} className="text-xs font-mono rounded-lg bg-blue-500/10 text-blue-400 p-2" disabled={draft[focused].length + token.length > (focused === 'subject' ? 200 : 8000)}
        onClick={() => setDraft({ ...draft, [focused]: draft[focused] + token })}>{token}</button>
    })}</div>
    <div className="rounded-xl bg-navy-900 p-4 text-xs space-y-2 break-words">
      <p className="text-ink-muted">{tr('Preview')}</p>
      <strong>{preview(draft.subject)}</strong><p className="whitespace-pre-wrap">{preview(draft.body)}</p>
    </div>
    {!valid && <p className="text-xs text-orange-400">{tr('Fill both fields and use only the listed placeholders.')}</p>}
    <div className="flex flex-wrap justify-between gap-2">
      <button className="audit-button" onClick={() => setDraft(preset)}><RotateCcw size={14}/>{tr('Restore default')}</button>
      <button className={primary} disabled={!valid} onClick={() => apply(draft.subject === preset.subject && draft.body === preset.body ? undefined : draft)}>{tr('Apply')}</button>
    </div>
  </AdminDialog>
}

type Preferences = NotificationPolicy | OrganizationNotificationSettings

export default function NotificationSettings({ organizationId }: { organizationId?: string }) {
  useLocale()
  const [prefs, setPrefs] = useState<Preferences>()
  const [editing, edit] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [changed, setChanged] = useState(false)
  useEffect(() => {
    if (config.appMode === 'mock') return
    let active = true
    const load = organizationId ? emailSettingsApi.getOrganization(organizationId) : emailSettingsApi.policy()
    load.then(result => { if (active) setPrefs(result) })
      .catch(() => { if (active) setStatus(tr('Failed to load notification settings')) })
    return () => { active = false }
  }, [organizationId])
  if (config.appMode === 'mock') return <p>{tr('Notifications require a server connection.')}</p>
  if (!prefs) return <p role="status" className="p-5 text-sm">{status || tr('Loading...')}</p>
  const local = 'defaults' in prefs ? prefs : undefined
  const global = 'templates' in prefs ? prefs : undefined
  const update = (value: Preferences) => { setPrefs(value); setChanged(true); setStatus('') }
  const save = async () => {
    setBusy(true)
    try {
      if (global) await emailSettingsApi.savePolicy(global)
      else if (local && organizationId) await emailSettingsApi.updateOrganization(organizationId, local)
      setChanged(false)
      setStatus(tr('Notification settings saved'))
    } catch { setStatus(tr('Failed to save notification settings')) } finally { setBusy(false) }
  }
  const renderRule = (key: string) => {
    const options = security.includes(key) ? ['off', 'admins'] : key === 'role_membership_changed'
      ? ['off', 'owners', 'managers'] : ['off', 'owners', 'managers', 'caretakers', 'team']
    return <div key={key} className="grid sm:grid-cols-[minmax(0,1fr)_minmax(180px,45%)_auto] items-center gap-3 p-4 text-sm hover:bg-navy-700/40">
      <label htmlFor={'rule-' + key}>{tr(labels[key]!)}
        {local && !local.rules[key] && <small className="block text-ink-muted">{tr('Global setting')} · {tr(audiences[local.defaults[key]!]!)}</small>}
        {global?.templates[key] && <small className="block text-blue-400">{tr('Custom template')}</small>}
      </label>
      <select id={'rule-' + key} className={input} value={prefs.rules[key] ?? ''} onChange={e => {
        const rules = { ...prefs.rules }
        if (e.target.value) rules[key] = e.target.value
        else delete rules[key]
        update({ ...prefs, rules })
      }}>
        {local && <option value="">{tr('Not configured')}</option>}
        {options.map(o => <option key={o} value={o}>{tr(audiences[o]!)}</option>)}
      </select>
      {global && <button className="audit-button" onClick={() => edit(key)}><FilePenLine size={14}/>{tr('Template')}</button>}
    </div>
  }
  return <section className="space-y-4">
    <div className="audit-hero rounded-2xl border border-blue-500/20 p-5 space-y-2">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Bell size={20} className="text-blue-400"/>{tr(global ? 'Default email notifications' : 'Notification Preferences')}</h2>
      <p className="text-xs leading-relaxed text-ink-secondary">{tr(global ? 'Organizations inherit these recipients unless they override an event. Only system administrators can edit templates.' : 'Not configured follows global settings, including future changes. Select recipients or turn off an event to override it for this organization.')}</p>
      <p className="text-xs leading-relaxed text-ink-muted">{tr('Caretakers come from client support cards. If none have access, owners and administrators are notified. Client accounts are excluded.')}</p>
      {local && !local.emailServiceAvailable && <p className="text-orange-400 text-xs">{tr('The global email service is disabled by a system administrator.')}</p>}
    </div>
    <fieldset disabled={busy} className="space-y-4 min-w-0">
      {global && <div className="bg-navy-800 border border-edge-subtle rounded-2xl divide-y divide-edge-subtle">
        <h3 className="flex items-center gap-2 p-4 font-semibold text-sm"><ShieldAlert size={18} className="text-orange-400"/>{tr('Security alerts')}</h3>
        <p className="px-4 py-3 text-xs text-ink-muted">{tr('Repeated alerts are limited to one per IP and account and 20 per event type every five minutes. All attempts remain in the audit.')}</p>
        {security.map(renderRule)}
      </div>}
      <div className="bg-navy-800 border border-edge-subtle rounded-2xl divide-y divide-edge-subtle">
        <div className="flex flex-wrap gap-3 items-center justify-between p-4"><h3 className="font-semibold text-sm">{tr('Organization events')}</h3>
          {local && <button className="audit-button" onClick={() => update({ ...local, rules: {}, inheritExpiryDays: true, expiryWarningDays: local.defaultDays })}><RotateCcw size={14}/>{tr('Use system defaults')}</button>}
        </div>
        {Object.keys(labels).filter(key => !security.includes(key)).map(renderRule)}
        <div className="flex flex-wrap justify-between items-center gap-3 p-4 text-sm">
          <label htmlFor="warning-days">{tr('Expiry warning window')} · {tr('days')}</label>
          {local && <label className="flex gap-2 items-center text-xs"><input type="checkbox" checked={local.inheritExpiryDays}
            onChange={e => update({ ...local, inheritExpiryDays: e.target.checked, expiryWarningDays: local.defaultDays })}/>{tr('Not configured')}</label>}
          <div className="w-24"><input className={input} id="warning-days" type="number" min={1} max={365} value={prefs.expiryWarningDays || ''} disabled={local?.inheritExpiryDays} onChange={e => update({ ...prefs, expiryWarningDays: Number(e.target.value) })}/></div>
        </div>
      </div>
    </fieldset>
    <div className="sticky bottom-2 z-10 rounded-xl bg-navy-800 border border-edge-default p-3 flex flex-wrap gap-3 justify-between items-center shadow-lg">
      <span role="status" className="text-xs text-ink-secondary">{status || (changed ? tr('Unsaved changes') : '')}</span>
      <button className={primary} onClick={save} disabled={!changed || busy || !Number.isInteger(prefs.expiryWarningDays) || prefs.expiryWarningDays < 1 || prefs.expiryWarningDays > 365}>{busy ? tr('Saving...') : tr('Save')}</button>
    </div>
    {global && editing && <TemplateEditor event={editing} policy={global} close={() => edit('')} apply={template => {
      const templates = { ...global.templates }
      if (template) templates[editing] = template
      else delete templates[editing]
      update({ ...global, templates }); edit('')
    }}/>}
  </section>
}
