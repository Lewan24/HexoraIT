import { useEffect, useState } from 'react'
import { History } from 'lucide-react'
import { retentionApi, type Retention } from '../api/audit'
import { tr } from '../i18n'
import AdminDialog from './AdminDialog'
import { config } from '../../config'

export default function RetentionControl() {
  const [settings, setSettings] = useState<Retention>()
  const [draft, setDraft] = useState<Retention>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (config.appMode !== 'mock') retentionApi.read().then(setSettings).catch(() => setError(tr('Unable to load audit logs')))
  }, [])
  if (config.appMode === 'mock') return null
  if (!settings) return <small role="status">{error}</small>
  const days = (n: number) => n ? n + ' ' + tr('days') : tr('Unlimited')
  const invalid = draft && draft.logDays > 0 && draft.inventoryDays > draft.logDays
  const save = async () => {
    if (!draft || invalid) return
    setBusy(true)
    try { await retentionApi.save(draft); setSettings(draft); setDraft(undefined) }
    catch { setError(tr('Failed to save settings')) } finally { setBusy(false) }
  }
  return <>
    <button className="audit-button flex-wrap" onClick={() => { setError(''); setDraft(settings) }}>
      <History size={15}/>{tr('Retention')} · {tr('Logs')} {days(settings.logDays)} · IP {days(settings.inventoryDays || settings.logDays)}
    </button>
    {draft && <AdminDialog title={tr('Audit retention')} close={() => setDraft(undefined)} busy={busy} error={error}>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save() }}>
        {(['logDays', 'inventoryDays'] as const).map(key => <label key={key} className="grid gap-1">
          {tr(key === 'logDays' ? 'Security logs (days)' : 'IP history (days)')}
          <input required type="number" min={0} max={36500} value={Number.isNaN(draft[key]) ? '' : draft[key]}
            onChange={e => setDraft({ ...draft, [key]: e.target.valueAsNumber })} className="rounded-xl border border-edge-default bg-navy-900 p-3"/>
          <span className="text-xs text-ink-muted">{tr(key === 'logDays' ? '0 keeps logs indefinitely.' : '0 uses all available logs. A shorter window only filters the inventory.')}</span>
        </label>)}
        {invalid && <p role="alert" className="text-red-400">{tr('IP history cannot exceed log retention.')}</p>}
        <p className="rounded-xl bg-orange-500/10 text-orange-400 p-4 text-xs leading-relaxed">{tr('Every 15 minutes, older logs are permanently deleted. IP bans and trusted addresses are preserved.')}</p>
        <div className="flex justify-end gap-3"><button type="button" className="audit-button" disabled={busy} onClick={() => setDraft(undefined)}>{tr('Cancel')}</button>
          <button disabled={busy || invalid} className="rounded-xl bg-blue-600 px-4 py-2 text-white disabled:opacity-50">{tr('Save')}</button></div>
      </form>
    </AdminDialog>}
  </>
}
