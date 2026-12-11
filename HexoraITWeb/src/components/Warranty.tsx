import { contextItem } from './ui/contextItems'
import ContextCommand, { ContextDelete } from './ui/ContextCommand'
import RecordIndex from './RecordIndex'
import { tr, useLocale, locale } from '../i18n'
import { useState, useEffect, useRef } from 'react'
import {
  Search, Plus, X, Edit2, Trash2, Star, ArrowLeft, Copy, Shield, Calendar, Phone, Mail, Building2,
  CheckCircle2, AlertTriangle, Clock, Upload, ChevronDown, Loader2,
} from 'lucide-react'
import { useApp } from '../context/useApp'
import { warrantyApi } from '../api/resources'
import type { WarrantyItem, WarrantyType } from '../api/types'
import DocumentAttachment from '../components/DocumentAttachment'
import { v7 as uuidv7 } from 'uuid';


const WARRANTY_TYPES: WarrantyType[] = ['Standard', 'Extended', 'On-Site NBD', 'Carry-In', 'Mail-In', 'Other']
const STATUS_FILTERS = ['All', 'Active', 'Expiring', 'Expired'] as const

const STATUS_STYLES = {
  active: { badge: 'text-green-400 bg-green-500/10 border-green-500/25', icon: CheckCircle2, label: 'Active' },
  expiring: { badge: 'text-orange-400 bg-orange-500/10 border-orange-500/25', icon: AlertTriangle, label: 'Expiring' },
  expired: { badge: 'text-red-400 bg-red-500/10 border-red-500/25', icon: Clock, label: 'Expired' },
}

function daysUntil(endDate: string): number {
  return Math.ceil((new Date(endDate).getTime() - Date.now()) / 86400000)
}

function formatDate(d: string): string {
  if (!d) return '—'
  try { return new Date(d).toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' }) }
  catch { return d }
}

function inp(error?: string) {
  return `w-full px-3 py-2 rounded-lg bg-navy-700 border text-ink-primary text-xs placeholder:text-ink-muted focus:outline-none transition-colors disabled:opacity-50 ${error ? 'border-red-500/50 focus:border-red-500' : 'border-edge-default focus:border-blue-500'}`
}

// ─── Warranty Form Modal ───────────────────────────────────────────────────────

interface FormProps {
  initial?: WarrantyItem
  onSave: (d: Omit<WarrantyItem, 'starred' | 'status' | 'document'>, pendingFile?: File) => Promise<void>
  onClose: () => void
}

function WarrantyForm({ initial, onSave, onClose }: FormProps) {
  useLocale()
  const { assets } = useApp()
  const [form, setForm] = useState({
    id: initial?.id ?? uuidv7(),
    name: initial?.name ?? '',
    vendor: initial?.vendor ?? '',
    serialNumber: initial?.serialNumber ?? '',
    assetId: initial?.assetId ?? '',
    purchaseDate: initial?.purchaseDate ?? '',
    warrantyEndDate: initial?.warrantyEndDate ?? '',
    warrantyType: (initial?.warrantyType ?? 'Standard') as WarrantyType,
    contactName: initial?.contactName ?? '',
    contactPhone: initial?.contactPhone ?? '',
    contactEmail: initial?.contactEmail ?? '',
    notes: initial?.notes ?? '',
  })
  const [pendingFile, setPendingFile] = useState<File | undefined>()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const firstRef = useRef<HTMLInputElement>(null)

  useEffect(() => { firstRef.current?.focus() }, [])
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !submitting) onClose() }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [onClose, submitting])

  const set = (k: string, v: unknown) => { setForm(f => ({ ...f, [k]: v })); setErrors(e => ({ ...e, [k]: '' })) }

  const submit = async () => {
    const e: Record<string, string> = {}
    if (!form.name.trim()) e.name = tr("Required")
    if (!form.warrantyEndDate) e.warrantyEndDate = tr("Required")
    setErrors(e)
    if (Object.keys(e).length || submitting) return
    setSubmitting(true)
    try {
      await onSave(form, pendingFile)
    } catch {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !submitting && onClose()}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative bg-navy-800 border border-edge-strong rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden" style={{ animation: 'modalIn 0.18s ease-out' }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-edge-subtle">
          <div>
            <h2 className="text-sm font-semibold text-ink-primary">{initial ? tr("Edit Warranty") : tr("Add Warranty")}</h2>
            <p className="text-[11px] text-ink-muted mt-0.5">{initial ? tr("Editing {{value1}}", { value1: initial.name }) : tr("Track a new warranty record")}</p>
          </div>
          <button onClick={() => !submitting && onClose()} disabled={submitting} className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-navy-700 transition-colors disabled:opacity-40"><X size={15} /></button>
        </div>

        <div className="px-5 py-4 space-y-3.5 max-h-[65vh] overflow-y-auto">
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Item Name *")}</label>
            <input ref={firstRef} value={form.name} onChange={e => set('name', e.target.value)} placeholder={tr("e.g. Dell PowerEdge R750")} maxLength={200}
              className={inp(errors.name)} disabled={submitting} />
            {errors.name && <p className="text-[10px] text-red-400 mt-1">{errors.name}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Vendor")}</label>
              <input value={form.vendor} onChange={e => set('vendor', e.target.value)} placeholder={tr("e.g. Dell Technologies")} maxLength={200} className={inp()} disabled={submitting} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Serial Number")}</label>
              <input value={form.serialNumber} onChange={e => set('serialNumber', e.target.value)} placeholder={tr("SN-XXXXX")} maxLength={200} className={inp() + ' font-mono'} disabled={submitting} />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Linked Asset (optional)")}</label>
            <div className="relative">
              <select value={form.assetId} onChange={e => set('assetId', e.target.value)} className={inp() + ' appearance-none pr-8'} disabled={submitting}>
                <option value="">{tr("— None —")}</option>
                {assets.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              <ChevronDown size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Purchase Date")}</label>
              <input type="date" value={form.purchaseDate} onChange={e => set('purchaseDate', e.target.value)} className={inp()} disabled={submitting} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Warranty Expires *")}</label>
              <input type="date" value={form.warrantyEndDate} onChange={e => set('warrantyEndDate', e.target.value)} className={inp(errors.warrantyEndDate)} disabled={submitting} />
              {errors.warrantyEndDate && <p className="text-[10px] text-red-400 mt-1">{errors.warrantyEndDate}</p>}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Warranty Type")}</label>
            <div className="relative">
              <select value={form.warrantyType} onChange={e => set('warrantyType', e.target.value as WarrantyType)} className={inp() + ' appearance-none pr-8'} disabled={submitting}>
                {WARRANTY_TYPES.map(t => <option key={t} value={t}>{tr(t)}</option>)}
              </select>
              <ChevronDown size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Contact Name")}</label>
              <input value={form.contactName} onChange={e => set('contactName', e.target.value)} placeholder={tr("Name")} maxLength={200} className={inp()} disabled={submitting} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Contact Phone")}</label>
              <input value={form.contactPhone} onChange={e => set('contactPhone', e.target.value)} placeholder={"+1-800…"} className={inp()} disabled={submitting} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Contact Email")}</label>
              <input value={form.contactEmail} onChange={e => set('contactEmail', e.target.value)} placeholder={tr("support@…")} className={inp()} disabled={submitting} />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Notes")}</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3} placeholder={tr("Any notes…")}
              className={inp() + ' resize-none leading-relaxed'} disabled={submitting} />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Document")}</label>
            <DocumentAttachment
              doc={initial?.document}
              entityId={initial?.id}
              pendingFileName={pendingFile?.name}
              onPendingFile={setPendingFile}
              uploadFn={warrantyApi.uploadDocument}
              downloadFn={warrantyApi.downloadDocument}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-edge-subtle bg-navy-900/50">
          <button onClick={() => !submitting && onClose()} disabled={submitting} className="px-3.5 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs transition-colors border border-edge-default disabled:opacity-40">{tr("Cancel")}</button>
          <button onClick={submit} disabled={submitting} className="px-3.5 py-2 rounded-lg bg-blue-500 hover:bg-blue-400 active:scale-95 text-white text-xs font-medium transition-all disabled:opacity-60 flex items-center gap-1.5" style={{ boxShadow: '0 1px 12px rgba(37,99,235,0.35)' }}>
            {submitting && <Loader2 size={12} className="animate-spin" />}
            {submitting ? tr("Saving…") : initial ? tr("Save Changes") : tr("Add Warranty")}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Detail Panel ──────────────────────────────────────────────────────────────

function WarrantyDetail({ item, onBack, onEdit, onDelete }: {
  item: WarrantyItem
  onBack?: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  useLocale()
  const { assets, toggleStarWarranty } = useApp()
  const [copiedField, setCopiedField] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const days = daysUntil(item.warrantyEndDate)
  const statusInfo = STATUS_STYLES[item.status]
  const StatusIcon = statusInfo.icon
  const linkedAsset = assets.find(a => a.id === item.assetId)

  const copy = (text: string, field: string) => {
    navigator.clipboard?.writeText(text).catch(() => {})
    setCopiedField(field)
    setTimeout(() => setCopiedField(null), 1800)
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await onDelete()
    } catch {
      setDeleting(false)
    }
    setDeleting(false)
    setConfirmDelete(false)
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6">
      {onBack && (
        <button onClick={onBack} className="flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink-primary transition-colors mb-4 @min-[44rem]/split:hidden">
          <ArrowLeft size={13} />  {tr("Back to list")} </button>
      )}

      {/* Header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-navy-700 border border-edge-default flex items-center justify-center flex-shrink-0">
            <Shield size={16} className="text-cyan-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-ink-primary wrap-anywhere"><RecordIndex index={item.sortIndex} />{item.name}</h2>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border flex items-center gap-1 ${statusInfo.badge}`}>
                <StatusIcon size={9} />{tr(statusInfo.label)}
              </span>
              {linkedAsset && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded border border-edge-default bg-navy-700 text-ink-muted">
                  {linkedAsset.name}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button onClick={() => toggleStarWarranty(item.id)}
            className={`p-2 rounded-lg border transition-all ${item.starred ? 'bg-yellow-500/10 border-yellow-500/30 text-yellow-400' : 'bg-navy-800 border-edge-default text-ink-muted hover:text-yellow-400'}`}>
            <Star size={13} fill={item.starred ? 'currentColor' : 'none'} />
          </button>
          <button onClick={onEdit} className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-navy-800 border border-edge-default text-ink-secondary text-xs hover:border-edge-strong transition-colors">
            <Edit2 size={12} /><span className="hidden sm:inline">{tr("Edit")}</span>
          </button>
          <button onClick={() => setConfirmDelete(true)} className="p-2 rounded-lg bg-navy-800 border border-edge-default text-ink-muted hover:text-red-400 hover:border-red-500/30 transition-all">
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* Info grid */}
      <div className="bg-navy-800 border border-edge-subtle rounded-xl p-4 sm:p-5 mb-4">
        <h3 className="text-xs font-semibold text-ink-primary mb-4 flex items-center gap-2"><Calendar size={13} className="text-blue-400" />  {tr("Warranty Details")}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-3 gap-x-4">
          <div>
            <p className="text-[10px] font-semibold text-ink-muted uppercase tracking-wider mb-1">{tr("Vendor")}</p>
            <p className="text-xs text-ink-primary flex items-center gap-1.5"><Building2 size={11} className="text-ink-muted" />{item.vendor || '—'}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-ink-muted uppercase tracking-wider mb-1">{tr("Serial Number")}</p>
            <div className="flex items-center gap-1.5">
              <p className="text-xs text-ink-primary font-mono">{item.serialNumber || '—'}</p>
              {item.serialNumber && (
                <button onClick={() => copy(item.serialNumber, 'serial')} className={`p-1 rounded transition-colors ${copiedField === 'serial' ? 'text-green-400' : 'text-ink-muted hover:text-blue-400'}`}><Copy size={11} /></button>
              )}
            </div>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-ink-muted uppercase tracking-wider mb-1">{tr("Purchase Date")}</p>
            <p className="text-xs text-ink-primary">{item.purchaseDate ? formatDate(item.purchaseDate) : '—'}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-ink-muted uppercase tracking-wider mb-1">{tr("Warranty Expires")}</p>
            <div className="flex items-center gap-2">
              <p className="text-xs text-ink-primary">{formatDate(item.warrantyEndDate)}</p>
              {item.warrantyEndDate && (
                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                  days > 30 ? 'text-green-400 bg-green-500/10 border-green-500/25'
                  : days > 0 ? 'text-orange-400 bg-orange-500/10 border-orange-500/25'
                  : 'text-red-400 bg-red-500/10 border-red-500/25'
                }`}>
                  {days > 0 ? tr('{{count}}d left', { count: days }) : tr('{{count}}d ago', { count: Math.abs(days) })}
                </span>
              )}
            </div>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-ink-muted uppercase tracking-wider mb-1">{tr("Warranty Type")}</p>
            <p className="text-xs text-ink-primary">{tr(item.warrantyType)}</p>
          </div>
        </div>
      </div>

      {(item.contactName || item.contactPhone || item.contactEmail) && (
        <div className="bg-navy-800 border border-edge-subtle rounded-xl p-4 sm:p-5 mb-4">
          <h3 className="text-xs font-semibold text-ink-primary mb-4 flex items-center gap-2"><Phone size={13} className="text-green-400" />  {tr("Support Contact")}</h3>
          <div className="space-y-2.5">
            {item.contactName && (
              <div className="flex items-center gap-2">
                <Building2 size={12} className="text-ink-muted flex-shrink-0" />
                <span className="text-xs text-ink-secondary">{item.contactName}</span>
              </div>
            )}
            {item.contactPhone && (
              <div className="flex items-center gap-2">
                <Phone size={12} className="text-ink-muted flex-shrink-0" />
                <span className="text-xs text-ink-secondary font-mono">{item.contactPhone}</span>
                <button onClick={() => copy(item.contactPhone, 'phone')} className={`p-1 rounded transition-colors ${copiedField === 'phone' ? 'text-green-400' : 'text-ink-muted hover:text-blue-400'}`}><Copy size={11} /></button>
              </div>
            )}
            {item.contactEmail && (
              <div className="flex items-center gap-2">
                <Mail size={12} className="text-ink-muted flex-shrink-0" />
                <span className="text-xs text-ink-secondary font-mono">{item.contactEmail}</span>
                <button onClick={() => copy(item.contactEmail, 'email')} className={`p-1 rounded transition-colors ${copiedField === 'email' ? 'text-green-400' : 'text-ink-muted hover:text-blue-400'}`}><Copy size={11} /></button>
              </div>
            )}
          </div>
        </div>
      )}

      {item.notes && (
        <div className="bg-navy-800 border border-edge-subtle rounded-xl p-4 sm:p-5 mb-4">
          <h3 className="text-xs font-semibold text-ink-primary mb-2">{tr("Notes")}</h3>
          <p className="text-xs text-ink-secondary leading-relaxed">{item.notes}</p>
        </div>
      )}

      {/* Document */}
      <div className="bg-navy-800 border border-edge-subtle rounded-xl p-4 sm:p-5">
        <h3 className="text-xs font-semibold text-ink-primary mb-3 flex items-center gap-2"><Upload size={13} className="text-purple-400" />  {tr("Document")}</h3>
        <DocumentAttachment
          doc={item.document}
          entityId={item.id}
          uploadFn={warrantyApi.uploadDocument}
          downloadFn={warrantyApi.downloadDocument}
        />
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !deleting && setConfirmDelete(false)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div className="relative bg-navy-800 border border-red-500/30 rounded-2xl shadow-2xl w-full max-w-sm p-6" style={{ animation: 'modalIn 0.15s ease-out' }} onClick={e => e.stopPropagation()}>
            <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto mb-4"><Trash2 size={18} className="text-red-400" /></div>
            <h3 className="text-sm font-semibold text-ink-primary text-center mb-1">{tr("Delete Warranty")}</h3>
            <p className="text-xs text-ink-muted text-center mb-5">{tr("Delete")} <span className="text-ink-primary font-mono"><RecordIndex index={item.sortIndex} />{item.name}</span>{tr("? This cannot be undone.")}</p>
            <div className="flex gap-2">
              <button onClick={() => setConfirmDelete(false)} disabled={deleting} className="flex-1 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs transition-colors border border-edge-default disabled:opacity-40">{tr("Cancel")}</button>
              <button onClick={handleDelete} disabled={deleting} className="flex-1 py-2 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-medium transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5">
                {deleting && <Loader2 size={12} className="animate-spin" />}
                {deleting ? tr("Deleting…") : tr("Delete")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Main ──────────────────────────────────────────────────────────────────────

export default function Warranty() {
  useLocale()
  const { warrantyItems, isLoading, reloadWarranties, addWarranty, updateWarranty, deleteWarranty, toggleStarWarranty, toast, canWrite } = useApp()

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('All')
  const [selectedId, setSelectedId] = useState<string | null>(
    () => warrantyItems[0]?.id ?? null
  )
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [editItem, setEditItem] = useState<WarrantyItem | null>(null)

  const filtered = warrantyItems.filter(w =>
    (statusFilter === 'All' || w.status === statusFilter.toLowerCase()) &&
    (w.name.toLowerCase().includes(query.toLowerCase()) ||
      w.vendor.toLowerCase().includes(query.toLowerCase()) ||
      w.serialNumber.toLowerCase().includes(query.toLowerCase()))
  )

  const effectiveSelectedId = selectedId ?? warrantyItems[0]?.id
  const selected = warrantyItems.find(w => w.id === effectiveSelectedId) ?? null

  const selectItem = (id: string) => {
    setSelectedId(id)
    setMobileDetailOpen(true)
  }

  const handleDelete = async (id = selected?.id) => {
    if (!id) return
    await deleteWarranty(id)
    toast(tr("Warranty deleted"))
    if (selected?.id === id) {
      setMobileDetailOpen(false)
      setSelectedId(null)
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 size={20} className="animate-spin text-ink-muted" />
      </div>
    )
  }

  return (<>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="workspace-title">{tr("Warranty Tracker")}</h1>
        <p className="mt-1 text-sm text-ink-muted">{warrantyItems.length}  {tr("items")}</p>
      </div>
      <button onClick={() => setAddOpen(true)} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-blue-500 px-3 text-sm font-medium text-white transition-colors hover:bg-blue-400" title={tr("Add warranty")}>
        <Plus size={14} aria-hidden="true" />{tr("Add warranty")}
      </button>
    </header>

    <div className="workspace-panel @container/split rounded-xl border border-edge-subtle bg-navy-900/50">
      {/* List Panel */}
      <div className={`flex flex-col rounded-xl border-edge-subtle bg-navy-900 @min-[44rem]/split:rounded-r-none @min-[44rem]/split:border-r flex-shrink-0 w-full @min-[44rem]/split:w-72 ${mobileDetailOpen ? 'hidden @min-[44rem]/split:flex' : 'flex'}`}>
        <div className="px-4 py-3 border-b border-edge-subtle flex-shrink-0">
          <div className="relative">
            <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={tr("Search warranties…")}
              className="w-full pl-7 pr-7 py-2 rounded-lg bg-navy-800 border border-edge-default text-ink-primary text-xs placeholder:text-ink-muted focus:border-blue-500 focus:outline-none transition-colors" />
            {query && <button onClick={() => setQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary transition-colors"><X size={11} /></button>}
          </div>
        </div>

        <div className="px-3 py-2 border-b border-edge-subtle flex-shrink-0 flex gap-1">
          {STATUS_FILTERS.map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-mono transition-colors ${statusFilter === s ? 'bg-blue-500 text-white' : 'bg-navy-800 text-ink-muted hover:text-ink-secondary border border-edge-subtle'}`}>
              {tr(s)}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-edge-subtle">
          {filtered.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 gap-3">
              <Shield size={22} className="text-ink-muted opacity-40" />
              <p className="text-xs text-ink-muted">{tr("No warranties found")}</p>
              <button onClick={() => setAddOpen(true)} className="text-[11px] text-blue-400 hover:text-blue-300 transition-colors">{tr("+ Add warranty")}</button>
            </div>
          )}
          {filtered.map(w => {
            const days = daysUntil(w.warrantyEndDate)
            const s = STATUS_STYLES[w.status]
            return (
              <div key={w.id} {...contextItem('warranty', w.id, w.name, { open: tr('Open details') })} onClick={() => selectItem(w.id)}
                className={`w-full px-4 py-3 text-left transition-all hover:bg-navy-800/80 cursor-pointer ${effectiveSelectedId === w.id ? 'bg-navy-800 @min-[44rem]/split:border-r-2 @min-[44rem]/split:border-blue-500' : ''}`}>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-sm font-medium text-ink-primary truncate"><RecordIndex index={w.sortIndex} />{w.name}</span>
                  <button data-context-action={tr(w.starred ? "Unstar" : "Star")} disabled={!canWrite("warranty", w.id)} onClick={e => { e.stopPropagation(); toggleStarWarranty(w.id) }}
                    className={`flex-shrink-0 transition-colors ${w.starred ? 'text-yellow-400' : 'text-ink-muted hover:text-yellow-400'}`}>
                    <Star size={10} fill={w.starred ? 'currentColor' : 'none'} />
                  </button>
                </div>
                {canWrite('warranty', w.id) && <>
                  <ContextCommand label={tr("Edit")} run={() => setEditItem(w)} />
                  <ContextDelete name={w.name} run={() => handleDelete(w.id)} />
                </>}
                <p className="text-[10px] text-ink-muted mb-1.5">{w.vendor}</p>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-mono text-ink-muted truncate">{w.serialNumber || '—'}</span>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${s.badge}`}>{tr(s.label)}</span>
                    {w.warrantyEndDate && (
                      <span className={`text-[9px] font-mono ${days > 0 ? 'text-ink-muted' : 'text-red-400'}`}>
                        {days > 0 ? tr('{{count}}d', { count: days }) : tr('{{count}}d ago', { count: Math.abs(days) })}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Detail Panel */}
      <div className={`min-w-0 flex-1 overflow-y-auto ${mobileDetailOpen ? 'block' : 'hidden @min-[44rem]/split:block'}`}>
        {selected ? (
          <WarrantyDetail
            item={selected}
            onBack={() => setMobileDetailOpen(false)}
            onEdit={() => setEditItem(selected)}
            onDelete={handleDelete}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <div className="w-14 h-14 rounded-2xl bg-navy-800 border border-edge-subtle flex items-center justify-center"><Shield size={24} className="text-ink-muted" /></div>
            <p className="text-sm text-ink-secondary font-medium">{tr("No warranties tracked")}</p>
            <p className="text-xs text-ink-muted">{tr("or")} <button onClick={() => setAddOpen(true)} className="text-blue-400 hover:text-blue-300 transition-colors">{tr("add a new warranty")}</button></p>
          </div>
        )}
      </div>
    </div>

    {/* Modals */}
    {addOpen && (
      <WarrantyForm
        onSave={async (d, pendingFile) => {
          await addWarranty({ ...d, starred: false })
          if (pendingFile) {
            try {
              await warrantyApi.uploadDocument(d.id, pendingFile)
            }
            catch { toast(tr("Warranty saved, but the document failed to upload"), 'error') }
          }
          setAddOpen(false)
          toast(tr("Warranty added"))

          await reloadWarranties()
        }}
        onClose={() => setAddOpen(false)}
      />
    )}
    {editItem && (
      <WarrantyForm
        initial={editItem}
        onSave={async d => {
          await updateWarranty({ ...editItem, ...d, document: editItem.document })
          setEditItem(null)
          toast(tr("Warranty updated"))
        }}
        onClose={() => setEditItem(null)}
      />
    )}
  </>)
}
