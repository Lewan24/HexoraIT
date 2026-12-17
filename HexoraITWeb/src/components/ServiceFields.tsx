import { billingLabel } from '../lib/serviceBillingLabel'
import { nextServiceDate } from '../lib/serviceSchedule'
import { localDashboardDay } from '../lib/dashboardDates'
import type { Contract, ExternalService } from '../api/types'
import { useApp } from '../context/useApp'
import { locale, tr } from '../i18n'

const field = 'mt-1.5 block w-full min-w-0 rounded-lg border border-edge-default bg-navy-700 p-2.5 text-xs text-ink-primary'
const properties = { registrar: 'Registrar', dns: 'DNS servers', issuer: 'Issuer', domains: 'Covered domains', installations: 'Installation points' }
function keys(service: ExternalService): (keyof typeof properties)[] {
  return service.kind === 'Domain' ? ['registrar', 'dns'] : service.kind === 'Certificate' ? ['issuer', 'domains', 'installations'] : []
}

function useReferences() {
  const { assets, knowledgeArticles, passwords, licenses, canRead, currentOrg } = useApp()
  const options = [
    { key: 'assetId', label: 'Asset', view: 'asset-detail', param: 'item', items: assets.filter(a => canRead('assets', a.id)) },
    { key: 'articleId', label: 'Knowledge Base', view: 'knowledge', param: 'record', items: knowledgeArticles.filter(a => canRead('knowledge', a.id)).map(a => ({ id: a.id, name: a.title })) },
    { key: 'licenseId', label: 'License', view: 'licenses', param: 'record', items: licenses.filter(a => canRead('licenses', a.id)) },
    { key: 'passwordId', label: 'Vault entry', view: 'passwords', param: 'password', items: passwords.filter(a => !a.deletedAt && canRead('passwords', a.id)) },
  ] as const
  return { options, org: currentOrg?.id }
}

export function ServiceFields({ value, change }: { value: ExternalService; change: (s: ExternalService) => void }) {
  const { options } = useReferences()
  return <div className="space-y-3 rounded-xl border border-edge-default p-3 text-xs text-ink-secondary">
    <div className="grid gap-3 sm:grid-cols-2">
      <label>{tr('Billing period')}<select className={field} value={value.billing} onChange={e => change({ ...value, billing: e.target.value })}>
        {['Monthly', 'Quarterly', 'Yearly', 'Other'].map(k => <option key={k} value={k}>{tr(k)}</option>)}
      </select></label>
      {value.scheduled && value.billing === 'Other' && <label>{tr('Interval in days')}<input type="number" min="1" max="36500" className={field}
        value={value.intervalDays ?? ''} onChange={e => change({ ...value, intervalDays: Number(e.target.value) || null })} /></label>}
      {(['noticeDate', 'renewalDate'] as const).filter(k => !value.scheduled || k !== 'renewalDate').map(k => <label key={k}>{tr(k === 'noticeDate' ? 'Cancellation deadline' : 'Renewal date')}
        <input type="date" className={field} value={value[k] ?? ''} onChange={e => change({ ...value, [k]: e.target.value || null })} />
      </label>)}
      {keys(value).map(k => <label key={k}>{tr(properties[k])}
        <input className={field} value={value[k] ?? ''} maxLength={['issuer', 'registrar'].includes(k) ? 200 : 2000}
          onChange={e => change({ ...value, [k]: e.target.value })} />
      </label>)}
    </div>
    <details>
      <summary className="cursor-pointer text-ink-link">{tr('Linked records')}</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {options.map(o => <label key={o.key}>{tr(o.label)}
          <select className={field} value={value[o.key] ?? ''} onChange={e => change({ ...value, [o.key]: e.target.value || null })}>
            <option value="">—</option>
            {o.items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </label>)}
      </div>
    </details>
  </div>
}

export function ServiceSummary({ contract, renew }: { contract: Contract; renew: () => void }) {
  const { options, org } = useReferences()
  const { canWrite } = useApp()
  const s = contract.service
  if (!s) return null
  const today = new Date(localDashboardDay(new Date()) * 86400000).toISOString().slice(0, 10)
  const forecast = s.scheduled && contract.endDate < today
    ? nextServiceDate(contract.startDate, s.billing, s.intervalDays ?? 0, today) : null
  return <section className="mx-4 mb-4 space-y-3 rounded-xl border border-edge-default p-3 text-xs text-ink-secondary">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="text-ink-primary">{tr(s.kind)} · {billingLabel(s)}</strong>
      {canWrite('contracts', contract.id) && <button className="rounded-lg bg-blue-500 px-3 py-2 font-medium text-white hover:bg-blue-400" onClick={renew}>{tr('Record renewal')}</button>}
    </div>
    <dl className="space-y-2">
      {([['Cancellation deadline', s.noticeDate], ['Renewal date', s.renewalDate], ['Next scheduled date', forecast], ...keys(s).map(k => [properties[k], s[k]])]).map(([label, text]) =>
        label && text ? <div key={label} className="flex flex-wrap justify-between gap-1"><dt className="text-ink-muted">{tr(label)}</dt><dd className="wrap-anywhere">{text}</dd></div> : null)}
    </dl>
    {options.map(o => {
      const item = o.items.find(i => i.id === s[o.key])
      if (!item || !org) return null
      const params = new URLSearchParams({ view: o.view, org, [o.param]: item.id })
      if ('folderId' in item && item.folderId) params.set('folder', String(item.folderId))
      return <a key={o.key} className="block wrap-anywhere text-ink-link hover:underline" href={'?' + params}>{tr(o.label)} · {item.name} ↗</a>
    })}
    {!!contract.renewals?.length && <details>
      <summary className="cursor-pointer text-ink-link">{tr('Renewal history')} ({contract.renewals.length})</summary>
      {contract.renewals.slice().reverse().map(r => <div key={r.at} className="mt-2 border-t border-edge-default pt-2 tabular-nums">
        <p className="text-ink-muted">{new Date(r.at).toLocaleString(locale())}</p>
        {r.paidOn && <p>{tr('Payment date')} · {r.paidOn}</p>}
        <p>{r.oldEnd} → {r.newEnd}</p><p>{r.oldCost} {r.oldCurrency} → {r.newCost} {r.newCurrency}</p>
      </div>)}
    </details>}
  </section>
}
