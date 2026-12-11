import { contextItem } from './ui/contextItems'
import ContextCommand from './ui/ContextCommand'
import RecordIndex from './RecordIndex'
import { tr, useLocale } from '../i18n'
import { useState, useEffect, useRef } from 'react'
import {
  Search, Plus, Eye, EyeOff, Copy, Tag, KeyRound, Clock,
  Edit2, Star, X, Trash2, RefreshCw, Shield, ChevronDown, ArrowLeft, Loader2, Upload,
} from 'lucide-react'
import { useApp } from '../context/useApp'
import type { PasswordEntry } from '../api/types'
import { config } from '../../config'
import { copyText } from '../lib/clipboard'
import { PASSWORD_CATEGORIES } from '../lib/passwordImport'
import PasswordGeneratorDialog from './PasswordGeneratorDialog'
import PasswordImportDialog from './PasswordImportDialog'

const STRENGTH_STYLES = {
  strong: 'text-green-400 bg-green-500/10 border-green-500/25',
  medium: 'text-orange-400 bg-orange-500/10 border-orange-500/25',
  weak: 'text-red-400 bg-red-500/10 border-red-500/25',
}
const STRENGTH_BAR = { strong: 'w-full bg-green-500', medium: 'w-2/3 bg-orange-500', weak: 'w-1/3 bg-red-500' }

function calcStrength(pw: string) {
  return pw.length >= 16 && /[A-Z]/.test(pw) && /[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw) ? 'strong' : pw.length >= 10 ? 'medium' : 'weak'
}

function inp(error?: string) {
  return `w-full px-3 py-2 rounded-lg bg-navy-700 border text-ink-primary text-xs placeholder:text-ink-muted focus:outline-none transition-colors disabled:opacity-50 ${error ? 'border-red-500/50 focus:border-red-500' : 'border-edge-default focus:border-blue-500'}`
}

// ─── Password Form Modal ───────────────────────────────────────────────────────

interface PwFormProps {
  initial?: PasswordEntry
  onSave: (d: Omit<PasswordEntry, 'id' | 'updatedAt' | 'strength'> & { password?: string }) => Promise<void>
  onClose: () => void
}

function PasswordForm({ initial, onSave, onClose }: PwFormProps) {
  useLocale()
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    username: initial?.username ?? '',
    password: '', // never pre-filled — the backend doesn't return stored secrets in list/edit views
    category: initial?.category ?? 'Other',
    tags: initial?.tags ?? [],
    starred: initial?.starred ?? false,
    notes: initial?.notes ?? '',
  })
  const [showPw, setShowPw] = useState(false)
  const [generatorOpen, setGeneratorOpen] = useState(false)
  const [tagInput, setTagInput] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const firstRef = useRef<HTMLInputElement>(null)

  useEffect(() => { firstRef.current?.focus() }, [])
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !submitting && !generatorOpen) onClose() }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [onClose, submitting, generatorOpen])

  const set = (k: string, v: unknown) => { setForm(f => ({ ...f, [k]: v })); setErrors(e => ({ ...e, [k]: '' })) }
  const addTag = () => { const t = tagInput.trim().toLowerCase(); if (t.length <= 100 && form.tags.length < 100 && t && !form.tags.includes(t)) set('tags', [...form.tags, t]); setTagInput('') }

  const validate = () => {
    const e: Record<string, string> = {}
    if (!form.name.trim()) e.name = tr("Required")
    // Password is required on create, optional on edit — leaving it blank
    // while editing keeps the existing stored credential unchanged.
    if (!initial && !form.password) e.password = tr("Required")
    setErrors(e); return Object.keys(e).length === 0
  }

  const strength = form.password ? calcStrength(form.password) : null

  const handleSubmit = async () => {
    if (!validate() || submitting) return
    setSubmitting(true)
    try {
      await onSave({
        name: form.name,
        username: form.username,
        category: form.category,
        tags: form.tags,
        starred: form.starred,
        notes: form.notes,
        ...(form.password ? { password: form.password } : {}),
      })
    } catch {
      setSubmitting(false)
    }
  }

  return (<>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !submitting && onClose()}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative bg-navy-800 border border-edge-strong rounded-2xl shadow-2xl w-full max-w-md overflow-hidden" style={{ animation: 'modalIn 0.18s ease-out' }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-edge-subtle">
          <div>
            <h2 className="text-sm font-semibold text-ink-primary">{initial ? tr("Edit Password") : tr("Add Password Entry")}</h2>
            <p className="text-[11px] text-ink-muted mt-0.5">{initial ? tr("Editing {{value1}}", { value1: initial.name }) : tr("Store a new credential securely")}</p>
          </div>
          <button onClick={() => !submitting && onClose()} disabled={submitting} className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-navy-700 transition-colors disabled:opacity-40"><X size={15} /></button>
        </div>

        <div className="px-5 py-4 space-y-3.5 max-h-[65vh] overflow-y-auto">
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Name *")}</label>
            <input ref={firstRef} value={form.name} onChange={e => set('name', e.target.value)} placeholder={tr("e.g. AWS Root Account")}
              maxLength={200} className={inp(errors.name)} disabled={submitting} />
            {errors.name && <p className="text-[10px] text-red-400 mt-1">{errors.name}</p>}
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Username / Email")}</label>
            <input value={form.username} onChange={e => set('username', e.target.value)} placeholder={tr("e.g. admin@corp.com")}
              maxLength={500} className={inp(errors.username) + ' font-mono'} disabled={submitting} />
            {errors.username && <p className="text-[10px] text-red-400 mt-1">{errors.username}</p>}
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[11px] font-medium text-ink-secondary">
                 {tr("Password")} {initial ? '' : '*'}
              </label>
              <button type="button" onClick={() => setGeneratorOpen(true)} disabled={submitting}
                className="flex items-center gap-1 text-[10px] text-blue-400 hover:text-blue-300 transition-colors disabled:opacity-40">
                <RefreshCw size={10} />  {tr("Generate")} </button>
            </div>
            <div className="relative">
              <input type={showPw ? 'text' : 'password'} value={form.password} onChange={e => set('password', e.target.value)}
                placeholder={initial ? tr("Leave blank to keep current password") : tr("Enter or generate a password")}
                maxLength={10000} className={inp(errors.password) + ' font-mono pr-10'} disabled={submitting} />
              <button type="button" onClick={() => setShowPw(!showPw)} disabled={submitting} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-secondary transition-colors disabled:opacity-40">
                {showPw ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>
            {form.password && strength && (
              <div className="mt-2 flex items-center gap-2">
                <div className="flex-1 h-1 rounded-full bg-navy-600 overflow-hidden">
                  <div className={`h-full rounded-full transition-all duration-500 ${STRENGTH_BAR[strength]}`} />
                </div>
                <span className={`text-[10px] font-mono ${strength === 'strong' ? 'text-green-400' : strength === 'medium' ? 'text-orange-400' : 'text-red-400'}`}>{tr(strength)}</span>
              </div>
            )}
            {initial && !form.password && (
              <p className="text-[10px] text-ink-muted mt-1.5">{tr("Current strength:")} <span className={STRENGTH_STYLES[initial.strength].split(' ')[0]}>{tr(initial.strength)}</span></p>
            )}
            {errors.password && <p className="text-[10px] text-red-400 mt-1">{errors.password}</p>}
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Category")}</label>
            <div className="relative">
              <select value={form.category} onChange={e => set('category', e.target.value)} className={inp() + ' appearance-none pr-8'} disabled={submitting}>
                {!PASSWORD_CATEGORIES.includes(form.category) && <option value={form.category}>{tr(form.category)}</option>}
                {PASSWORD_CATEGORIES.map(c => <option key={c} value={c}>{tr(c)}</option>)}
              </select>
              <ChevronDown size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Tags")}</label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {form.tags.map(t => (
                <span key={t} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-navy-700 border border-edge-subtle text-[11px] text-ink-secondary font-mono">
                  {t}<button type="button" onClick={() => set('tags', form.tags.filter(x => x !== t))} disabled={submitting} className="text-ink-muted hover:text-red-400 transition-colors ml-0.5">×</button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input value={tagInput} onChange={e => setTagInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTag() } }}
                placeholder={tr("Add tag…")} maxLength={100} className={inp() + ' flex-1'} disabled={submitting} />
              <button type="button" onClick={addTag} disabled={submitting} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-ink-secondary text-xs hover:bg-navy-600 transition-colors disabled:opacity-40"><Tag size={11} /></button>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Notes")}</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3} placeholder={tr("Any notes…")}
              maxLength={100000} className={inp() + ' resize-none leading-relaxed'} disabled={submitting} />
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-t border-edge-subtle bg-navy-900/50">
          <label className="flex items-center gap-2 cursor-pointer">
            <div onClick={() => !submitting && set('starred', !form.starred)} className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition-all ${form.starred ? 'bg-yellow-500/20 border-yellow-500/50' : 'border-edge-strong'}`}>
              {form.starred && <Star size={10} className="text-yellow-400 fill-yellow-400" />}
            </div>
            <span className="text-xs text-ink-secondary">{tr("Add to favorites")}</span>
          </label>
          <div className="flex gap-2">
            <button onClick={() => !submitting && onClose()} disabled={submitting} className="px-3.5 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs transition-colors border border-edge-default disabled:opacity-40">{tr("Cancel")}</button>
            <button onClick={handleSubmit} disabled={submitting} className="px-3.5 py-2 rounded-lg bg-blue-500 hover:bg-blue-400 active:scale-95 text-white text-xs font-medium transition-all disabled:opacity-60 flex items-center gap-1.5" style={{ boxShadow: '0 1px 12px rgba(37,99,235,0.35)' }}>
              {submitting && <Loader2 size={12} className="animate-spin" />}
              {submitting ? tr("Saving…") : initial ? tr("Save Changes") : tr("Save Entry")}
            </button>
          </div>
        </div>
      </div>
    </div>
    {generatorOpen && <PasswordGeneratorDialog onClose={() => setGeneratorOpen(false)} onUse={password => {
      set('password', password)
      setGeneratorOpen(false)
    }} />}
  </>)
}

// ─── Detail Panel ─────────────────────────────────────────────────────────────

function PasswordDetail({ selected, onBack, onEdit, onDelete }: {
  selected: PasswordEntry
  onBack?: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  useLocale()
  const { toggleStarPassword, revealPassword, canWrite, toast } = useApp()
  const [revealed, setRevealed] = useState<{
    id: string
    value: string
  } | null>(null)
  const [revealing, setRevealing] = useState(false)
  const [copied, setCopied] = useState<'user' | 'pass' | null>(null)

  const ensureRevealed = async (show = true): Promise<string | null> => {
    if (revealed?.id === selected.id)
      return revealed.value

    setRevealing(true)

    try {
      const value = await revealPassword(selected.id)

      if (show) setRevealed({
        id: selected.id,
        value
      })

      return value
    } 
    catch (ex) {
      console.error(ex)
      return null
    } 
    finally {
      setRevealing(false)
    }
  }

  const toggleReveal = async () => {
    if (revealed?.id === selected.id) {
      setRevealed(null)
      return
    }

    await ensureRevealed()
  }

  const copy = async (text: string | Promise<string | null>, which: 'user' | 'pass') => {
    try {
      if (!await copyText(text)) return
      setCopied(which)
      setTimeout(() => setCopied(null), 1800)
    } catch { toast(tr('Failed to copy to clipboard'), 'error') }
  }

  const copyPassword = () => copy(
    revealed?.id === selected.id ? revealed.value : ensureRevealed(false),
    'pass',
  )

  return (
    <div {...contextItem("passwords", selected.id, selected.name)} className="mx-auto max-w-4xl p-4 sm:p-6">
      {onBack && (
        <button onClick={onBack} className="flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink-primary transition-colors mb-4 @min-[44rem]/split:hidden">
          <ArrowLeft size={13} />  {tr("Back to list")} </button>
      )}

      {/* Header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-navy-700 border border-edge-default flex items-center justify-center flex-shrink-0">
            <KeyRound size={16} className="text-blue-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-ink-primary wrap-anywhere"><RecordIndex index={selected.sortIndex} />{selected.name}</h2>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <span className="text-[10px] font-mono bg-navy-700 text-ink-muted px-1.5 py-0.5 rounded border border-edge-subtle">{tr(selected.category)}</span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${STRENGTH_STYLES[selected.strength]}`}>{tr(selected.strength)}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button data-context-action={tr(selected.starred ? "Unstar" : "Star")} disabled={!canWrite('passwords', selected.id)} onClick={() => toggleStarPassword(selected.id)}
            className={`p-2 rounded-lg border transition-all ${selected.starred ? 'bg-yellow-500/10 border-yellow-500/30 text-yellow-400' : 'bg-navy-800 border-edge-default text-ink-muted hover:text-yellow-400'}`}>
            <Star size={13} fill={selected.starred ? 'currentColor' : 'none'} />
          </button>
          <button data-context-action={tr("Edit")} disabled={!canWrite('passwords', selected.id)} onClick={onEdit} className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-navy-800 border border-edge-default text-ink-secondary text-xs hover:border-edge-strong transition-colors disabled:opacity-40">
            <Edit2 size={12} /><span className="hidden sm:inline">{tr("Edit")}</span>
          </button>
          <button data-context-action={tr("Delete")} data-context-danger="true" disabled={!canWrite('passwords', selected.id)} onClick={onDelete} className="p-2 rounded-lg bg-navy-800 border border-edge-default text-ink-muted hover:text-red-400 hover:border-red-500/30 transition-all disabled:opacity-40">
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* Credentials card */}
      <div className="bg-navy-800 border border-edge-subtle rounded-xl p-4 sm:p-5 mb-4 space-y-4">
        <h3 className="text-xs font-semibold text-ink-primary flex items-center gap-2"><Shield size={13} className="text-blue-400" />  {tr("Credentials")}</h3>

        <div>
          <label className="text-[10px] font-semibold text-ink-muted uppercase tracking-wider">{tr("Username / Email")}</label>
          <div className="flex items-center gap-2 mt-1.5">
            <div className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-navy-700 border border-edge-default font-mono text-xs sm:text-sm text-ink-primary truncate">{selected.username}</div>
            <button data-context-action={tr("Copy username")} onClick={() => copy(selected.username, 'user')} title={tr("Copy username")}
              className={`p-2.5 rounded-lg border flex-shrink-0 transition-all ${copied === 'user' ? 'bg-green-500/10 border-green-500/30 text-green-400' : 'bg-navy-700 border-edge-default text-ink-muted hover:text-blue-400 hover:border-blue-500/30'}`}>
              <Copy size={13} />
            </button>
          </div>
        </div>

        <div>
          <label className="text-[10px] font-semibold text-ink-muted uppercase tracking-wider">{tr("Password")}</label>
          <div className="flex items-center gap-2 mt-1.5">
            <div className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-navy-700 border border-edge-default font-mono text-xs sm:text-sm text-ink-primary tracking-widest truncate">
              {revealing ? <Loader2 size={13} className="animate-spin text-ink-muted" /> : revealed?.id === selected.id ? revealed.value : '•'.repeat(16)}
            </div>
            <button data-context-action={tr(revealed?.id === selected.id ? "Hide" : "Reveal")} onClick={toggleReveal} disabled={revealing} title={revealed?.id === selected.id ? tr("Hide") : tr("Reveal")}
              className={`p-2.5 rounded-lg border flex-shrink-0 transition-all disabled:opacity-50 ${revealed?.id === selected.id ? 'bg-blue-500/10 border-blue-500/30 text-blue-400' : 'bg-navy-700 border-edge-default text-ink-muted hover:text-ink-primary'}`}>
              {revealed?.id === selected.id ? <EyeOff size={13} /> : <Eye size={13} />}
            </button>
            <button data-context-action={tr("Copy password")} onClick={copyPassword} disabled={revealing} title={tr("Copy password")}
              className={`p-2.5 rounded-lg border flex-shrink-0 transition-all disabled:opacity-50 ${copied === 'pass' ? 'bg-green-500/10 border-green-500/30 text-green-400' : 'bg-navy-700 border-edge-default text-ink-muted hover:text-blue-400 hover:border-blue-500/30'}`}>
              <Copy size={13} />
            </button>
          </div>

          <div className="mt-2.5 flex items-center gap-3">
            <div className="flex-1 h-1 rounded-full bg-navy-600 overflow-hidden">
              <div className={`h-full rounded-full transition-all duration-500 ${STRENGTH_BAR[selected.strength]}`} />
            </div>
            <span className={`text-[10px] font-mono ${selected.strength === 'strong' ? 'text-green-400' : selected.strength === 'medium' ? 'text-orange-400' : 'text-red-400'}`}>
              {tr(selected.strength)}
            </span>
          </div>
          {copied === 'pass' && <p className="text-[10px] text-green-400 mt-1.5 font-mono">{tr("✓ Copied to clipboard")}</p>}
        </div>
      </div>

      {selected.notes && (
        <div className="bg-navy-800 border border-edge-subtle rounded-xl p-4 sm:p-5 mb-4">
          <h3 className="text-xs font-semibold text-ink-primary mb-2">{tr("Notes")}</h3>
          <p className="whitespace-pre-wrap break-words text-xs text-ink-secondary leading-relaxed">{selected.notes}</p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-navy-800 border border-edge-subtle rounded-xl p-4">
          <h3 className="text-xs font-semibold text-ink-primary mb-3 flex items-center gap-2"><Tag size={12} className="text-purple-500" />  {tr("Tags")}</h3>
          {selected.tags.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {selected.tags.map(t => <span key={t} className="px-2 py-0.5 rounded-md bg-navy-700 text-[11px] text-ink-secondary font-mono border border-edge-subtle">{t}</span>)}
            </div>
          ) : <p className="text-xs text-ink-muted">{tr("No tags")}</p>}
        </div>

        <div className="bg-navy-800 border border-edge-subtle rounded-xl p-4">
          <h3 className="text-xs font-semibold text-ink-primary mb-3 flex items-center gap-2"><Clock size={12} className="text-cyan-400" />  {tr("Metadata")}</h3>
          <div className="space-y-1.5 text-[11px]">
            <div className="flex justify-between"><span className="text-ink-muted">{tr("Last updated")}</span><span className="text-ink-secondary font-mono">{selected.updatedAt}</span></div>
            <div className="flex justify-between"><span className="text-ink-muted">{tr("Strength")}</span><span className={`font-mono ${selected.strength === 'strong' ? 'text-green-400' : selected.strength === 'medium' ? 'text-orange-400' : 'text-red-400'}`}>{tr(selected.strength)}</span></div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function PasswordVault() {
  const { currentOrg } = useApp()
  return currentOrg ? <PasswordVaultWorkspace key={currentOrg.id} /> : null
}

function PasswordVaultWorkspace() {
  useLocale()
  const { passwords, isLoading, addPassword, updatePassword, deletePassword, canWrite, toggleStarPassword, importPasswords, reloadPasswords } = useApp()

  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [editEntry, setEditEntry] = useState<PasswordEntry | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<PasswordEntry | null>(null)
  const [deleting, setDeleting] = useState(false)

  const usedCategories = Array.from(new Set(passwords.map(entry => entry.category).filter(Boolean)))
    .sort((a, b) => tr(a).localeCompare(tr(b)))
  const activeCategory = usedCategories.includes(category) ? category : ''
  const filtered = passwords.filter(p =>
    (!activeCategory || p.category === activeCategory) &&
    (p.name.toLowerCase().includes(query.toLowerCase()) || p.username.toLowerCase().includes(query.toLowerCase()) || p.category.toLowerCase().includes(query.toLowerCase()) || p.tags.some(t => t.includes(query.toLowerCase())))
  )

  const selected =
  passwords.find(p => p.id === selectedId)
  ?? filtered[0]
  ?? passwords[0]
  ?? null

  const selectEntry = (id: string) => {
    setSelectedId(id)
    setMobileDetailOpen(true)
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deletePassword(deleteTarget.id)
      if (selectedId === deleteTarget.id) setSelectedId(passwords.find(p => p.id !== deleteTarget.id)?.id ?? null)
      setDeleteTarget(null)
      setMobileDetailOpen(false)
    } finally {
      setDeleting(false)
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
        <h1 className="workspace-title">{tr("Password Vault")}</h1>
        <p className="mt-1 text-sm text-ink-muted">{passwords.length}  {tr("entries")}</p>
      </div>
      <div className="flex items-center gap-2">
        {config.appMode === 'http' && canWrite('passwords') && <button type="button" onClick={() => setImportOpen(true)}
          className="flex items-center gap-1.5 rounded-lg border border-edge-default px-2 py-1.5 text-xs text-ink-secondary hover:bg-navy-700">
          <Upload size={13} />{tr('Import')}
        </button>}
        <button disabled={!canWrite('passwords')} onClick={() => setAddOpen(true)} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-blue-500 px-3 text-sm font-medium text-white transition-colors hover:bg-blue-400 disabled:opacity-40" aria-label={tr("Add entry")} title={tr("Add entry")}>
          <Plus size={14} aria-hidden="true" />{tr("Add entry")}
        </button>
      </div>
    </header>

    <div className="workspace-panel @container/split rounded-xl border border-edge-subtle bg-navy-900/50">
      {/* List panel */}
      <div className={`
        flex flex-col rounded-xl border-edge-subtle bg-navy-900 @min-[44rem]/split:rounded-r-none @min-[44rem]/split:border-r flex-shrink-0 w-full
        @min-[44rem]/split:w-72
        ${mobileDetailOpen ? 'hidden @min-[44rem]/split:flex' : 'flex'}
      `}>
        <div className="px-4 py-3 border-b border-edge-subtle flex-shrink-0">
          <div className="relative">
            <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={tr("Search…")}
              className="w-full pl-7 pr-7 py-2 rounded-lg bg-navy-800 border border-edge-default text-ink-primary text-xs placeholder:text-ink-muted focus:border-blue-500 focus:outline-none transition-colors" />
            {query && <button onClick={() => setQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary transition-colors"><X size={11} /></button>}
          </div>
        </div>

        <label className="flex items-center gap-2 border-b border-edge-subtle px-4 py-2 text-xs text-ink-muted">
          {tr('Category')}
          <select value={activeCategory} onChange={event => setCategory(event.target.value)} className={inp()}>
            <option value="">{tr('All categories')}</option>
            {usedCategories.map(value => <option key={value} value={value}>{tr(value)}</option>)}
          </select>
        </label>

        <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-edge-subtle">
          {filtered.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 gap-2">
              <KeyRound size={20} className="text-ink-muted opacity-40" />
              <p className="text-xs text-ink-muted">{tr("No entries found")}</p>
            </div>
          )}
          {filtered.map(p => (
            <button key={p.id} {...contextItem('passwords', p.id, p.name, { open: tr('Open details') })} onClick={() => selectEntry(p.id)}
              className={`w-full px-4 py-3 text-left transition-all hover:bg-navy-800/80 ${selectedId === p.id ? 'bg-navy-800 @min-[44rem]/split:border-r-2 @min-[44rem]/split:border-blue-500' : ''}`}>
              <div className="flex items-center justify-between gap-2 mb-1">
                {canWrite('passwords', p.id) && <>
                  <ContextCommand label={tr("Edit")} run={() => setEditEntry(p)} />
                  <ContextCommand label={tr("Delete")} run={() => setDeleteTarget(p)} danger />
                  <ContextCommand label={tr(p.starred ? "Unstar" : "Star")} run={() => { void toggleStarPassword(p.id).catch(() => {}) }} />
                </>}
                <span className="text-sm font-medium text-ink-primary truncate"><RecordIndex index={p.sortIndex} />{p.name}</span>
                {p.starred && <Star size={10} className="text-yellow-400 fill-yellow-400 flex-shrink-0" />}
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] text-ink-muted font-mono truncate">{p.username}</span>
                <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded border flex-shrink-0 ${STRENGTH_STYLES[p.strength]}`}>{tr(p.strength)}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-1">
                <span className="text-[9px] text-ink-muted font-mono bg-navy-700 px-1.5 py-0.5 rounded border border-edge-subtle">{tr(p.category)}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Detail panel */}
      <div className={`min-w-0 flex-1 overflow-y-auto ${mobileDetailOpen ? 'block' : 'hidden @min-[44rem]/split:block'}`}>
        {selected ? (
          <PasswordDetail
            key={`${selected.id}:${selected.updatedAt}`}
            selected={selected}
            onBack={() => setMobileDetailOpen(false)}
            onEdit={() => setEditEntry(selected)}
            onDelete={() => setDeleteTarget(selected)}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <div className="w-14 h-14 rounded-2xl bg-navy-800 border border-edge-subtle flex items-center justify-center"><KeyRound size={24} className="text-ink-muted" /></div>
            <p className="text-sm text-ink-secondary font-medium">{tr("Select an entry")}</p>
            {canWrite('passwords') && <p className="text-xs text-ink-muted">{tr("or")} <button onClick={() => setAddOpen(true)} className="text-blue-400 hover:text-blue-300 transition-colors">{tr("add a new password")}</button></p>}
          </div>
        )}
      </div>
    </div>

    {/* Modals */}
    {importOpen && canWrite('passwords') && <PasswordImportDialog
      onClose={() => setImportOpen(false)} loadVault={reloadPasswords} onImport={importPasswords}
      canReplace={id => canWrite('passwords', id)} />}
    {addOpen && canWrite('passwords') && (
      <PasswordForm
        onSave={async d => { await addPassword(d as Omit<PasswordEntry, 'id' | 'updatedAt' | 'strength'> & { password: string }); setAddOpen(false) }}
        onClose={() => setAddOpen(false)}
      />
    )}
    {editEntry && canWrite('passwords', editEntry.id) && (
      <PasswordForm
        initial={editEntry}
        onSave={async d => { await updatePassword({ ...editEntry, ...d }); setEditEntry(null) }}
        onClose={() => setEditEntry(null)}
      />
    )}

    {deleteTarget && canWrite('passwords', deleteTarget.id) && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !deleting && setDeleteTarget(null)}>
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
        <div className="relative bg-navy-800 border border-red-500/30 rounded-2xl shadow-2xl w-full max-w-sm p-6" style={{ animation: 'modalIn 0.15s ease-out' }} onClick={e => e.stopPropagation()}>
          <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto mb-4"><Trash2 size={18} className="text-red-400" /></div>
          <h3 className="text-sm font-semibold text-ink-primary text-center mb-1">{tr("Delete Password Entry")}</h3>
          <p className="text-xs text-ink-muted text-center mb-5">{tr("Delete")} <span className="text-ink-primary font-mono"><RecordIndex index={deleteTarget.sortIndex} />{deleteTarget.name}</span>{tr("? This cannot be undone.")}</p>
          <div className="flex gap-2">
            <button onClick={() => setDeleteTarget(null)} disabled={deleting} className="flex-1 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs transition-colors border border-edge-default disabled:opacity-40">{tr("Cancel")}</button>
            <button onClick={handleDelete} disabled={deleting} className="flex-1 py-2 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-medium transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5">
              {deleting && <Loader2 size={12} className="animate-spin" />}
              {deleting ? tr("Deleting…") : tr("Delete")}
            </button>
          </div>
        </div>
      </div>
    )}
  </>)
}
