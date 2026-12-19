import { useEffect, useState } from 'react'
import { Bell, Clock3, FilePenLine, RotateCcw, ShieldAlert } from 'lucide-react'
import { emailSettingsApi, type NotificationPolicy, type OrganizationNotificationSettings, type MailTemplate } from '../api/resources'
import { tr, useLocale } from '../i18n'
import AdminDialog from './AdminDialog'
import { config } from '../../config'

const labels: Record<string, string> = {
  client_task_closed: 'Client task completed', client_incident_closed: 'Client incident closed',
  client_task_reminder: 'Unattended client tasks', client_incident_reminder: 'Unattended client incidents',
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
  selected: 'Selected administrators', reporter: 'Reporting client', off: 'Disabled', admins: 'System administrators', managers: 'Owners and administrators',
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
  const reminder = event === 'client_task_reminder' || event === 'client_incident_reminder'
  const title = event === 'client_task_reminder' ? 'Konfiguracja drukarki' : 'Brak połączenia z VPN'
  const days = Number.isInteger(policy.clientReminderDays) && policy.clientReminderDays >= 1 && policy.clientReminderDays <= 365 ? policy.clientReminderDays : 2
  const [previewTime] = useState(Date.now)
  const created = new Date(previewTime - days * 86400000).toISOString().slice(0, 16).replace('T', ' ')
  const samples: Record<string, string> = {
    subject: reminder ? title : tr(labels[event]!), organization: 'HexoraIT',
    message: reminder ? `Zgłoszenie „${title}” nadal czeka na podjęcie.\n\nZgłaszający: Anna Nowak\nData zgłoszenia: ${created} UTC\nCzas oczekiwania: ${days} ${days === 1 ? 'dzień' : 'dni'}.` : tr('Sample event details'),
    time: new Date(previewTime).toISOString().slice(0, 19).replace('T', ' '), ...(security.includes(event) ? { ip: '192.0.2.14', account: 'user@example.test' } : {}),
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
    <section className="space-y-2">
      <p className="text-sm font-medium">{tr('Preview')}</p>
      <div className="bg-[#eef2f8] rounded-xl p-3 sm:p-5">
        <article className="rounded-xl bg-white overflow-hidden border border-[#dfe5ef] wrap-anywhere" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
          <div className="bg-[#151f36] text-white text-xl font-bold px-6 py-4">Hexora<span className="text-[#a5b4fc]">IT</span></div>
          <div className="p-6">
            <span className={`inline-block px-2.5 py-1 text-xs font-bold rounded-md ${security.includes(event) ? 'bg-[#fff1ee] text-[#b42318]' : reminder ? 'bg-[#fef3c7] text-[#92400e]' : 'bg-[#eef2ff] text-[#4338ca]'}`}>
              {security.includes(event) ? 'Bezpieczeństwo' : reminder ? 'Przypomnienie o zgłoszeniu' : 'Powiadomienie'}
            </span>
            <h3 className="mt-4 mb-4 text-[23px] leading-[30px] font-bold text-[#152238]">{preview(draft.subject)}</h3>
            <div className="space-y-4 text-base leading-[25px] text-[#33435b]">{preview(draft.body).split(/\n\n/).map((part, i) => <p key={i} className="whitespace-pre-line">{part}</p>)}</div>
          </div>
          <footer className="px-6 py-4 text-[13px] text-[#586880] border-t border-[#e3eaf3]">Wiadomość automatyczna z systemu HexoraIT.</footer>
        </article>
      </div>
    </section>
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
  const reminderDays = prefs.clientReminderDays ?? local?.defaultClientReminderDays ?? 2
  const validInterval = Number.isInteger(reminderDays) && reminderDays >= 1 && reminderDays <= 365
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
    const selected = prefs.rules[key]?.startsWith('selected:') ? prefs.rules[key].slice(9).split(',').filter(Boolean) : null
    const options = key.endsWith('_closed') ? ['off','reporter'] : security.includes(key) ? ['off', 'admins', 'selected'] : key === 'role_membership_changed'
      ? ['off', 'owners', 'managers'] : ['off', 'owners', 'managers', 'caretakers', 'team']
    return <div key={key} className={`grid items-center gap-3 p-4 text-sm hover:bg-navy-700/40 ${local ? 'sm:grid-cols-[minmax(0,1fr)_minmax(180px,45%)]' : 'xl:grid-cols-[minmax(0,1fr)_minmax(190px,38%)_auto] sm:grid-cols-[1fr_auto]'}`}>
      <label className={global ? 'sm:col-span-2 xl:col-span-1' : ''} htmlFor={'rule-' + key}>{tr(labels[key]!)}
        {local && !local.rules[key] && <small className="block text-ink-muted">{tr('Global setting')} · {tr(audiences[local.defaults[key]!]!)}</small>}
        {global?.templates[key] && <small className="block text-blue-400">{tr('Custom template')}</small>}
      </label>
      <select id={'rule-' + key} className={input} value={selected ? 'selected' : prefs.rules[key] ?? ''} onChange={e => {
        const rules = { ...prefs.rules }
        if (e.target.value) rules[key] = e.target.value === 'selected' ? 'selected:' : e.target.value
        else delete rules[key]
        update({ ...prefs, rules })
      }}>
        {local && <option value="">{tr('Not configured')}</option>}
        {options.map(o => <option key={o} value={o}>{tr(audiences[o]!)}</option>)}
      </select>
      {global && <button className="audit-button" aria-label={tr('Edit template') + ' · ' + tr(labels[key]!)} onClick={() => edit(key)}><FilePenLine size={14}/>{tr('Edit template')}</button>}
      {global && selected && <fieldset className="col-span-full grid gap-2 sm:grid-cols-2 motion-safe:animate-[fadeSlideIn_180ms_ease-out]">
        <legend className="mb-2 text-xs text-ink-secondary">{tr('Selected administrators')} · {selected.length}</legend>
        {Array.from(new Set([...(global.administrators ?? []).map(a => a.id), ...selected])).map(id => {
          const admin = global.administrators?.find(a => a.id === id)
          return <label key={id} className="flex items-center gap-3 rounded-xl border border-edge-default p-3 has-checked:border-blue-500 cursor-pointer">
            <input type="checkbox" className="size-4 accent-blue-500" checked={selected.includes(id)} onChange={e =>
              update({...global,rules:{...global.rules,[key]:'selected:'+(e.target.checked ? [...selected,id] : selected.filter(v => v !== id)).join(',')}})}/>
            <span className="min-w-0 wrap-anywhere">{admin?.displayName ?? tr('Unavailable')}<small className="block text-ink-muted">{admin?.email ?? id}</small></span>
          </label>
        })}
        {!selected.length && <p className="text-xs text-amber-400">{tr('Select at least one administrator.')}</p>}
      </fieldset>}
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
          {local && <button className="audit-button" onClick={() => update({ ...local, rules: {}, inheritExpiryDays: true, expiryWarningDays: local.defaultDays, clientReminderDays: null })}><RotateCcw size={14}/>{tr('Use system defaults')}</button>}
        </div>
        <section className="divide-y divide-edge-subtle">
          <div className="space-y-2 bg-navy-750 p-4">
            <h4 className="flex items-center gap-2 font-semibold text-sm"><Clock3 size={16} className="text-ink-link"/>{tr('Client report reminders')}</h4>
            <p className="text-xs leading-relaxed text-ink-secondary">{tr('The first reminder is sent after the selected number of days. Reminders repeat at this interval until staff start work or assign the task.')}</p>
          </div>
          {renderRule('client_task_reminder')}
          {renderRule('client_incident_reminder')}
          <div className="flex flex-wrap gap-3 p-4 text-sm items-center">
            <label htmlFor="client-reminder-days" className="mr-auto">{tr('Reminder interval in days')}</label>
            {local && <select className="max-w-full rounded-lg bg-navy-900 border border-edge-default p-2 text-sm" aria-label={tr('Reminder interval source')}
              value={local.clientReminderDays == null ? 'inherit' : 'custom'}
              onChange={e => update({ ...local, clientReminderDays: e.target.value === 'inherit' ? null : local.defaultClientReminderDays })}>
              <option value="inherit">{tr('Not configured')} · {local.defaultClientReminderDays} {tr('days')}</option>
              <option value="custom">{tr('Custom interval')}</option>
            </select>}
            <div className="w-24"><input className={input} id="client-reminder-days" type="number" min={1} max={365}
              disabled={!!local && local.clientReminderDays == null} value={reminderDays || ''} aria-invalid={!validInterval}
              onChange={e => update({ ...prefs, clientReminderDays: Number(e.target.value) })}/></div>
            {!validInterval && <p role="alert" className="text-xs text-red-400">{tr('Enter a whole number from 1 to 365.')}</p>}
          </div>
        </section>
        {[
          { title: 'Tasks and projects', keys: ['client_task_created','client_task_updated','client_task_closed','task_created','task_status_changed','task_due','project_created'] },
          { title: 'Incidents and equipment', keys: ['incident_created','client_incident_closed','incident_status_changed','asset_unavailable'] },
          { title: 'Deadlines and renewals', keys: ['license_expiring','contract_expiring','warranty_expiring','plan_due','article_review'] },
          { title: 'Access and membership', keys: ['role_membership_changed'] },
        ].map(group => <section key={group.title} className="divide-y divide-edge-subtle">
          <h4 className="bg-navy-750 text-ink-secondary text-xs font-semibold px-4 py-3">{tr(group.title)}</h4>
          {group.keys.map(renderRule)}
        </section>)}
        <div className="flex flex-wrap justify-between items-center gap-3 p-4 text-sm">
          <label htmlFor="warning-days">{tr('Expiry warning window')} · {tr('days')}</label>
          {local && <select aria-label={tr('Expiry warning window')} className="rounded-lg bg-navy-900 border border-edge-default p-2 text-sm max-w-full" value={local.inheritExpiryDays ? 'inherit' : 'custom'}
            onChange={e => update({ ...local, inheritExpiryDays: e.target.value === 'inherit', expiryWarningDays: local.defaultDays })}>
            <option value="inherit">{tr('Not configured')} · {local.defaultDays} {tr('days')}</option>
            <option value="custom">{tr('Custom warning window')}</option>
          </select>}
          <div className="w-24"><input className={input} id="warning-days" type="number" min={1} max={365} value={prefs.expiryWarningDays || ''} disabled={local?.inheritExpiryDays} onChange={e => update({ ...prefs, expiryWarningDays: Number(e.target.value) })}/></div>
        </div>
      </div>
    </fieldset>
    <div className="sticky bottom-2 z-10 rounded-xl bg-navy-800 border border-edge-default p-3 flex flex-wrap gap-3 justify-between items-center shadow-lg">
      <span role="status" className="text-xs text-ink-secondary">{status || (changed ? tr('Unsaved changes') : '')}</span>
      <button className={primary} onClick={save} disabled={!changed || Object.values(prefs.rules).includes("selected:") || busy || !validInterval || !Number.isInteger(prefs.expiryWarningDays) || prefs.expiryWarningDays < 1 || prefs.expiryWarningDays > 365}>{busy ? tr('Saving...') : tr('Save')}</button>
    </div>
    {global && editing && <TemplateEditor event={editing} policy={global} close={() => edit('')} apply={template => {
      const templates = { ...global.templates }
      if (template) templates[editing] = template
      else delete templates[editing]
      update({ ...global, templates }); edit('')
    }}/>}
  </section>
}
