import { CommentCount, MentionField, DiscussionButton } from './Discussion'
import { contextItem } from './ui/contextItems'
import { ContextDelete } from './ui/ContextCommand'
import LinkedAsset from './LinkedAsset'
import RecordIndex from './RecordIndex'
import { tr, useLocale, locale } from '../i18n'
import { useState } from 'react'
import {
  Plus, X, Edit2, Trash2, Tag, Calendar,
  CheckCircle2, Circle, Clock, Ban, Loader2, DollarSign
} from 'lucide-react'
import { useApp } from '../context/useApp'
import type { Plan, Priority, PlanStatus } from '../api/types'
import { useWorkspaceRecord } from '../lib/workspaceHistory'

const STATUSES: PlanStatus[] = ['planned', 'in-progress', 'completed', 'cancelled']
const PRIORITIES: Priority[] = ['high', 'medium', 'low']

const STATUS_CONFIG: Record<PlanStatus, { cls: string; label: string; icon: React.ReactNode }> = {
  planned:     { cls: 'bg-blue-500/15 text-blue-400 border-blue-500/30',     label: 'Planned',     icon: <Circle size={10} /> },
  'in-progress': { cls: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',   label: 'In Progress', icon: <Clock size={10} /> },
  completed:   { cls: 'bg-green-500/15 text-green-400 border-green-500/30',  label: 'Completed',   icon: <CheckCircle2 size={10} /> },
  cancelled:   { cls: 'bg-navy-500/20 text-ink-muted border-edge-default',   label: 'Cancelled',   icon: <Ban size={10} /> },
}

const PRIORITY_CONFIG: Record<Priority, { cls: string; dot: string; label: string }> = {
  high:   { cls: 'text-red-400 bg-red-500/10 border-red-500/25',     dot: 'bg-red-400',    label: 'High' },
  medium: { cls: 'text-orange-400 bg-orange-500/10 border-orange-500/25', dot: 'bg-orange-400', label: 'Medium' },
  low:    { cls: 'text-green-400 bg-green-500/10 border-green-500/25',   dot: 'bg-green-400',  label: 'Low' },
}

const inp = (err?: string) =>
  `w-full px-3 py-2 rounded-lg bg-navy-700 border text-ink-primary text-xs placeholder:text-ink-muted focus:outline-none transition-colors disabled:opacity-50 ${err ? 'border-red-500/50 focus:border-red-500' : 'border-edge-default focus:border-blue-500'}`

// ─── Plan Modal ───────────────────────────────────────────────────────────────

function PlanModal({ initial, onClose, onSave, onDelete }: {
  initial?: Plan
  onClose: () => void
  onSave: (p: Omit<Plan, 'id' | 'createdAt'>) => Promise<void>
  onDelete?: () => Promise<void>
}) {
  useLocale()
  const { assets, subnets, canWrite } = useApp()
  const editable = canWrite('plans', initial?.id)

  const [form, setForm] = useState({
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    priority: initial?.priority ?? 'medium' as Priority,
    status: initial?.status ?? 'planned' as PlanStatus,
    targetDate: initial?.targetDate ?? '',
    tags: initial?.tags.join(', ') ?? '',
    estimatedHours: initial?.estimatedHours?.toString() ?? '',
    estimatedCost: initial?.estimatedCost ?? 0,
    assetIds: initial?.assetIds ?? [],
    subnetIds: initial?.subnetIds ?? [],
  })
  const [linkedSearch, setLinkedSearch] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const set = (k: string, v: unknown) => {
    setForm(f => ({ ...f, [k]: v }))
    setErrors(e => ({ ...e, [k]: '' }))
  }

  const submit = async () => {
    const e: Record<string, string> = {}
    if (!form.title.trim()) e.title = tr("Required")
    const hours = form.estimatedHours === '' ? null : Number(form.estimatedHours)
    if (hours !== null && (!Number.isFinite(hours) || hours < 0 || hours > 1000000))
      e.estimatedHours = tr('Enter between 0 and 1,000,000 hours')
    setErrors(e)
    if (Object.keys(e).length || submitting) return
    setSubmitting(true)
    try {
      await onSave({
        title: form.title.trim(),
        description: form.description.trim(),
        priority: form.priority as Priority,
        status: form.status as PlanStatus,
        targetDate: form.targetDate,
        tags: form.tags.split(',').map(t => t.trim()).filter(Boolean),
        estimatedHours: hours,
        estimatedCost: Number(form.estimatedCost),
        assetIds: form.assetIds,
        subnetIds: form.subnetIds
      })
    } catch {
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!onDelete) return
    setDeleting(true)
    try {
      await onDelete()
    } catch {
      setDeleting(false)
    }
  }

  const busy = submitting || deleting

  const toggleAsset = (id: string) => {
    setForm(f => ({
      ...f,
      assetIds: f.assetIds.includes(id)
        ? f.assetIds.filter(x => x !== id)
        : [...f.assetIds, id]
    }))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !busy && onClose()}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative bg-navy-800 border border-edge-strong rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
        style={{ animation: 'modalIn 0.18s ease-out' }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-edge-subtle">
          <div>
            <h2 className="text-sm font-semibold text-ink-primary">{initial ? (editable ? tr("Edit Plan") : tr("Plan details")) : tr("Add Plan")}</h2>
            <p className="text-[11px] text-ink-muted mt-0.5">{tr("Strategic initiative or project plan")}</p>
          </div>
          <button onClick={() => !busy && onClose()} disabled={busy} className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-navy-700 transition-colors disabled:opacity-40"><X size={14} /></button>
        </div>
        <fieldset disabled={busy || !editable} className="px-6 py-5 space-y-4 max-h-[65vh] overflow-y-auto">
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Title *")}</label>
            <input value={form.title} onChange={e => set('title', e.target.value)} placeholder={tr("e.g. Network Upgrade Q3")} maxLength={200} className={inp(errors.title)} autoFocus disabled={busy} />
            {errors.title && <p className="text-[10px] text-red-400 mt-1">{errors.title}</p>}
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Description")}</label>
            <MentionField resource="plans" recordId={initial?.id} value={form.description} onChange={e => set('description', e.target.value)} rows={3}
              placeholder={tr("Goals, scope, and key deliverables…")} className={inp() + ' resize-none'} disabled={busy} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Priority")}</label>
              <select value={form.priority} onChange={e => set('priority', e.target.value)} className={inp()} disabled={busy}>
                {PRIORITIES.map(p => <option key={p} value={p}>{tr(PRIORITY_CONFIG[p].label)}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Status")}</label>
              <select value={form.status} onChange={e => set('status', e.target.value)} className={inp()} disabled={busy}>
                {STATUSES.map(s => <option key={s} value={s}>{tr(STATUS_CONFIG[s].label)}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Target Date")}</label>
            <input type="date" value={form.targetDate} onChange={e => set('targetDate', e.target.value)} className={inp()} disabled={busy} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <label className="block text-[11px] font-medium text-ink-secondary">
              {tr('Estimated hours')}
              <input type="number" min="0" max="1000000" step="any" inputMode="decimal" value={form.estimatedHours}
                onChange={e => set('estimatedHours', e.target.value)} placeholder="8" className={'mt-1.5 ' + inp(errors.estimatedHours)} />
              {errors.estimatedHours && <span role="alert" className="text-red-400">{errors.estimatedHours}</span>}
            </label>
            <label className="block text-[11px] font-medium text-ink-secondary">
              {tr("Estimated Cost")}
              <input type="number" min="0" step="0.01" value={form.estimatedCost}
                onChange={e => set('estimatedCost', e.target.value)} placeholder="25000" className={'mt-1.5 ' + inp()} />
            </label>
          </div>
          <label className="block"><span className="sr-only">{tr('Search linked resources')}</span><input type="search" value={linkedSearch} onChange={event => setLinkedSearch(event.target.value)} placeholder={tr('Search linked resources')} maxLength={200} className={inp()} /></label>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">
               {tr("Linked Assets")} </label>

            <div className="max-h-40 overflow-y-auto bg-navy-700 border border-edge-default rounded-lg p-2 space-y-1">
              {assets.length === 0 && (
                <p className="text-xs text-ink-muted">
                   {tr("No assets available")} </p>
              )}

              {assets.filter(asset => asset.name.toLowerCase().includes(linkedSearch.toLowerCase())).map(asset => (
                <label
                  key={asset.id}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-navy-600 cursor-pointer">
                  <input type="checkbox" disabled={busy} checked={form.assetIds.includes(asset.id)} onChange={() => toggleAsset(asset.id)}/>

                  <span className="text-xs text-ink-primary">
                    {asset.name}
                  </span>
                </label>
              ))}
            </div>

            {form.assetIds.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {assets.filter(asset => form.assetIds.includes(asset.id)).map(asset => (
                  <LinkedAsset key={asset.id} asset={asset} />
                ))}
              </div>
            )}
          </div>
          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-ink-secondary">{tr('Linked networks')}</label>
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-edge-default bg-navy-700 p-2">
              {subnets.length === 0 && <p className="p-2 text-xs text-ink-muted">{tr('No networks available')}</p>}
              {subnets.filter(subnet => `${subnet.name} ${subnet.cidr}`.toLowerCase().includes(linkedSearch.toLowerCase())).map(subnet => <label key={subnet.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-navy-600">
                <input type="checkbox" disabled={busy} checked={form.subnetIds.includes(subnet.id)} onChange={() => setForm(previous => ({ ...previous, subnetIds: previous.subnetIds.includes(subnet.id) ? previous.subnetIds.filter(id => id !== subnet.id) : [...previous.subnetIds, subnet.id] }))} />
                <span className="min-w-0 text-xs text-ink-primary">{subnet.name}<span className="ml-2 font-mono text-[10px] text-ink-muted">{subnet.cidr}</span></span>
              </label>)}
            </div>
            {form.subnetIds.filter(id => !subnets.some(subnet => subnet.id === id)).map(id => <div key={id} className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/25 p-2 text-xs text-ink-muted"><span>{tr('Unavailable linked network')}</span><button type="button" disabled={busy || !editable} onClick={() => setForm(previous => ({ ...previous, subnetIds: previous.subnetIds.filter(value => value !== id) }))} className="text-blue-400">{tr('Remove link')}</button></div>)}
            {form.subnetIds.length > 0 && <p className="text-[10px] text-ink-muted">{tr('Selected networks: {{count}}', { count: form.subnetIds.length })}</p>}
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Tags (comma-separated)")}</label>
            <input value={form.tags} onChange={e => set('tags', e.target.value)} placeholder={tr("network, infrastructure, q3")} maxLength={10099} className={inp()} disabled={busy} />
          </div>
        </fieldset>
        {initial && <DiscussionButton resource="plans" recordId={initial.id}/>}
        <div className="flex items-center justify-between px-6 py-4 border-t border-edge-subtle bg-navy-900/40">
          {initial && onDelete && editable ? (
            confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-ink-muted">{tr("Delete this plan?")}</span>
                <button onClick={handleDelete} disabled={deleting} className="text-[11px] text-red-400 hover:text-red-300 font-medium disabled:opacity-50 flex items-center gap-1">
                  {deleting && <Loader2 size={10} className="animate-spin" />}  {tr("Yes")} </button>
                <button onClick={() => setConfirmDelete(false)} disabled={deleting} className="text-[11px] text-ink-muted hover:text-ink-secondary disabled:opacity-50">{tr("No")}</button>
              </div>
            ) : (
              <button onClick={() => setConfirmDelete(true)} disabled={busy} className="flex items-center gap-1.5 text-xs text-ink-muted hover:text-red-400 transition-colors disabled:opacity-40">
                <Trash2 size={12} />  {tr("Delete")} </button>
            )
          ) : <div />}
          <div className="flex gap-2">
            <button onClick={() => !busy && onClose()} disabled={busy} className="px-4 py-1.5 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs border border-edge-default transition-colors disabled:opacity-40">{tr("Cancel")}</button>
            <button hidden={!editable} onClick={submit} disabled={busy} className="px-4 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-xs font-medium transition-all active:scale-95 disabled:opacity-60 flex items-center gap-1.5"
              style={{ boxShadow: '0 1px 10px rgba(37,99,235,0.3)' }}>
              {submitting && <Loader2 size={11} className="animate-spin" />}
              {submitting ? tr("Saving…") : initial ? tr("Save Changes") : tr("Add Plan")}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Plan Card ────────────────────────────────────────────────────────────────

function PlanCard({ plan, onClick, onDelete }: { plan: Plan; onClick: () => void; onDelete?: () => Promise<void> }) {
  useLocale()
  const { subnets } = useApp()
  const sc = STATUS_CONFIG[plan.status]
  const pc = PRIORITY_CONFIG[plan.priority]

  return (
    <button {...contextItem("plans", plan.id, plan.title, { open: tr(onDelete ? "Edit" : "Open details") })} onClick={onClick}
      className="cursor-pointer w-full text-left bg-navy-800 border border-edge-subtle rounded-xl px-4 py-4 hover:border-edge-default hover:bg-navy-750 transition-all group">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="text-sm font-semibold text-ink-primary wrap-anywhere"><CommentCount resource="plans" recordId={plan.id} /><RecordIndex index={plan.sortIndex} />{plan.title}</p>
            {plan.estimatedCost > 0 && (
              <span className="flex flex-wrap items-center gap-1 text-xs text-orange-400">
                {tr("Estimated cost:")}
                <span className="inline-flex items-center gap-1"><DollarSign size={11} />{plan.estimatedCost.toLocaleString(locale())}</span>
              </span>
            )}
          </div>
          {plan.description && (
            <p className="text-xs text-ink-muted mt-1 line-clamp-2 leading-relaxed">{plan.description}</p>
          )}

          {plan.assetIds.length > 0 && (
            <span className="
              text-[12px] text-ink-muted
            ">
              {plan.assetIds.length}  {tr("assets included")} </span>
          )}
        </div>
        <Edit2 size={12} className="text-ink-muted opacity-0 group-hover:opacity-100 transition-opacity mt-0.5 flex-shrink-0" />
      </div>

      <div className="flex items-center gap-2 mt-3 flex-wrap">
        <span className={`inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded-md border font-semibold ${pc.cls}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${pc.dot}`} />
          {tr(pc.label)}
        </span>
        <span className={`inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded-md border ${sc.cls}`}>
          {sc.icon} {tr(sc.label)}
        </span>
        {plan.estimatedHours != null && (
          <span title={tr('Estimated hours')} className="inline-flex items-center gap-1 text-[11px] tabular-nums text-ink-secondary">
            <Clock size={12} /> {plan.estimatedHours.toLocaleString(locale(), { maximumFractionDigits: 10 })} h
          </span>
        )}
        {plan.targetDate && (
          <span className="inline-flex items-center gap-1 text-[10px] text-ink-muted">
            <Calendar size={9} /> {plan.targetDate}
          </span>
        )}
      </div>

      {onDelete && <ContextDelete name={plan.title} run={onDelete} />}
      {!!plan.subnetIds?.length && <div className="mt-2 flex flex-wrap gap-1.5">{plan.subnetIds.slice(0, 3).map(id => { const subnet = subnets.find(network => network.id === id); return <span key={id} className="rounded-md border border-blue-500/20 bg-blue-500/5 px-2 py-1 text-[10px] text-blue-400">{subnet ? `${subnet.name} · ${subnet.cidr}` : tr('Linked network')}</span> })}{plan.subnetIds.length > 3 && <span className="text-xs text-ink-muted">+{plan.subnetIds.length - 3}</span>}</div>}
      {plan.tags.length > 0 && (
        <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
          <Tag size={9} className="text-ink-muted" />
          {plan.tags.map(t => (
            <span key={t} className="text-[10px] text-ink-muted px-1.5 py-0.5 rounded-full bg-navy-700 border border-edge-subtle">{t}</span>
          ))}
        </div>
      )}
    </button>
  )
}

// ─── Plans ────────────────────────────────────────────────────────────────────

export default function Plans() {
  useLocale()
  const { plans, isLoading, addPlan, updatePlan, deletePlan, canWrite } = useApp()
  const [statusFilter, setStatusFilter] = useState<PlanStatus | 'all'>('all')
  const [priorityFilter, setPriorityFilter] = useState<Priority | 'all'>('all')
  const [creating, setCreating] = useState(false)
  const { selectedId, openRecord, closeRecord, removeRecord } = useWorkspaceRecord()
  const initial = plans.find(plan => plan.id === selectedId)

  const filtered = plans.filter(p =>
    (statusFilter === 'all' || p.status === statusFilter) &&
    (priorityFilter === 'all' || p.priority === priorityFilter)
  ).sort((a, b) => (a.targetDate || '9999-12-31').localeCompare(b.targetDate || '9999-12-31'))

  const counts: Record<PlanStatus | 'all', number> = {
    all: plans.length,
    planned: plans.filter(p => p.status === 'planned').length,
    'in-progress': plans.filter(p => p.status === 'in-progress').length,
    completed: plans.filter(p => p.status === 'completed').length,
    cancelled: plans.filter(p => p.status === 'cancelled').length,
  }

  const handleSave = async (data: Omit<Plan, 'id' | 'createdAt'>) => {
    if (initial) {
      await updatePlan({ ...initial, ...data })
      closeRecord()
    } else {
      await addPlan(data)
    }
    setCreating(false)
  }

  const handleDelete = async (id: string) => {
    await deletePlan(id)
    removeRecord(id)
    setCreating(false)
  }

  if (isLoading) {
    return (
      <div className="p-6 flex items-center justify-center h-64">
        <Loader2 size={20} className="animate-spin text-ink-muted" />
      </div>
    )
  }

  return (
    <div>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between mb-5 gap-3">
        <div>
          <h1 className="workspace-title text-ink-primary">{tr("Plans")}</h1>
          <p className="text-xs text-ink-muted mt-0.5">{plans.length}  {tr("plans total")}</p>
        </div>
        <button hidden={!canWrite('plans')} onClick={() => setCreating(true)}
          className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-500 hover:bg-blue-400 active:scale-95 text-white text-sm font-medium transition-all flex-shrink-0"
          style={{ boxShadow: '0 1px 12px rgba(37,99,235,0.3)' }}>
          <Plus size={14} />  {tr("New Plan")} </button>
      </div>

      {/* Summary counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {STATUSES.map(s => {
          const sc = STATUS_CONFIG[s]
          return (
            <div key={s}
              onClick={() => setStatusFilter(statusFilter === s ? 'all' : s)}
              className={`bg-navy-800 border rounded-xl p-3.5 cursor-pointer transition-all hover:-translate-y-0.5 ${statusFilter === s ? 'border-blue-500/40' : 'border-edge-subtle'}`}>
              <p className="text-2xl font-semibold font-mono text-ink-primary">{counts[s]}</p>
              <div className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md border mt-1.5 ${sc.cls}`}>
                {sc.icon} {tr(sc.label)}
              </div>
            </div>
          )
        })}
      </div>

      {/* Filter tabs */}
      <div className="mb-3 flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl border border-edge-subtle bg-navy-800 p-1">
        {(['all', ...STATUSES] as const).map(s => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${statusFilter === s ? 'bg-navy-600 text-ink-primary' : 'text-ink-muted hover:text-ink-secondary'}`}>
            {tr(s === 'all' ? "All" : STATUS_CONFIG[s].label)}
            <span className="ml-1.5 text-[10px] text-ink-muted">{counts[s]}</span>
          </button>
        ))}
      </div>

      {/* Priority filter pills */}
      <div className="flex items-center gap-2 mb-5 flex-wrap">
        <span className="text-[11px] text-ink-muted">{tr("Priority:")}</span>
        {(['all', ...PRIORITIES] as const).map(p => (
          <button key={p} onClick={() => setPriorityFilter(p)}
            className={`px-2.5 py-1 rounded-full text-[11px] border transition-colors ${
              priorityFilter === p
                ? p === 'all' ? 'bg-blue-500/15 border-blue-500/40 text-blue-400' : `${PRIORITY_CONFIG[p].cls}`
                : 'border-edge-default text-ink-muted hover:text-ink-secondary bg-navy-800'
            }`}>
            {tr(p === 'all' ? "All" : PRIORITY_CONFIG[p].label)}
          </button>
        ))}
      </div>

      {/* Plan list */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <CheckCircle2 size={28} className="text-ink-muted opacity-30" />
          <p className="text-sm text-ink-muted">{tr("No plans match your filters")}</p>
          <button hidden={!canWrite('plans')} onClick={() => setCreating(true)} className="text-xs text-blue-400 hover:text-blue-300 transition-colors">{tr("+ Add Plan")}</button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(plan => (
            <PlanCard key={plan.id} plan={plan} onDelete={canWrite("plans", plan.id) ? () => handleDelete(plan.id) : undefined} onClick={() => openRecord(plan.id)} />
          ))}
        </div>
      )}

      {(creating || initial) && (
        <PlanModal
          initial={initial}
          onClose={initial ? closeRecord : () => setCreating(false)}
          onSave={handleSave}
          onDelete={initial ? () => handleDelete(initial.id) : undefined}
        />
      )}
    </div>
  )
}
