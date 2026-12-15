import { contextItem } from './ui/contextItems'
import ContextCommand from './ui/ContextCommand'
import RecordIndex from './RecordIndex'
import { tr, useLocale } from '../i18n'
import { useState, useEffect, useId, useMemo, useRef, useCallback, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  Search, Plus, Eye, EyeOff, Copy, Tag, KeyRound, Clock,
  Edit2, Star, Trash2, RefreshCw, Shield, ChevronDown, ChevronRight, Loader2, Upload,
  Ellipsis, Folder, FolderOpen, FolderPlus, RotateCcw, UserRound, Check, GripVertical, CornerLeftUp,
} from 'lucide-react'
import { useApp } from '../context/useApp'
import type { PasswordEntry, PasswordFolder } from '../api/types'
import { passwordsApi } from '../api/resources'
import { copyText } from '../lib/clipboard'
import { PASSWORD_CATEGORIES } from '../lib/passwordImport'
import { folderOptions, folderTrail } from '../lib/passwordFolders'
import { closeWorkspacePanel, openWorkspacePanel, updateWorkspaceParams, useWorkspaceLocation } from '../lib/workspaceHistory'
import { useVaultDrag, type VaultItem } from '../lib/useVaultDrag'
import { MODULE_ID } from '../lib/permissions'
import { useContextActions } from './ui/useContextActions'
import PasswordGeneratorDialog from './PasswordGeneratorDialog'
import PasswordImportDialog from './PasswordImportDialog'
import { PasswordDialog } from './PasswordDialog'
import { passwordDialogButton, passwordDialogPrimary, passwordInput } from './passwordDialogStyles'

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
  folderId?: string | null
  folders: PasswordFolder[]
  allowFolderChange: boolean
  onSave: (d: Omit<PasswordEntry, 'id' | 'updatedAt' | 'strength'> & { password?: string }) => Promise<void>
  onClose: () => void
}

function PasswordForm({ initial, folderId, folders, allowFolderChange, onSave, onClose }: PwFormProps) {
  useLocale()
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    username: initial?.username ?? '',
    password: '', // never pre-filled — the backend doesn't return stored secrets in list/edit views
    category: initial?.category ?? 'Other',
    tags: initial?.tags ?? [],
    starred: initial?.starred ?? false,
    notes: initial?.notes ?? '',
    folderId: initial ? initial.folderId ?? null : folderId ?? null,
  })
  const [showPw, setShowPw] = useState(false)
  const [generatorOpen, setGeneratorOpen] = useState(false)
  const [tagInput, setTagInput] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const firstRef = useRef<HTMLInputElement>(null)
  const formId = useId()
  const [saveError, setSaveError] = useState(false)

  useEffect(() => { firstRef.current?.focus() }, [])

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
    setSaveError(false)
    try {
      await onSave({
        name: form.name,
        username: form.username,
        category: form.category,
        tags: form.tags,
        starred: form.starred,
        notes: form.notes,
        folderId: form.folderId,
        ...(form.password ? { password: form.password } : {}),
      })
    } catch {
      setSaveError(true)
    } finally {
      setSubmitting(false)
    }
  }

  return (<>
    <PasswordDialog title={initial ? tr('Edit Password') : tr('Add Password Entry')}
      busy={submitting} onClose={onClose} footer={<>
        <button type="button" className={passwordDialogButton} onClick={onClose} disabled={submitting}>{tr('Cancel')}</button>
        <button type="submit" form={formId} className={passwordDialogPrimary} disabled={submitting}>
          {submitting && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}
          {submitting ? tr('Saving…') : initial ? tr('Save Changes') : tr('Save Entry')}
        </button>
      </>}>
        <form id={formId} noValidate className="space-y-3.5" onSubmit={event => { event.preventDefault(); void handleSubmit() }}>
          <div>
            <label htmlFor={formId + '-name'} className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Name *")}</label>
            <input id={formId + '-name'} required aria-invalid={!!errors.name} aria-describedby={errors.name ? formId + '-name-error' : undefined} ref={firstRef} value={form.name} onChange={e => set('name', e.target.value)} placeholder={tr("e.g. AWS Root Account")}
              maxLength={200} className={inp(errors.name)} disabled={submitting} />
            {errors.name && <p id={formId + '-name-error'} role="alert" className="text-[10px] text-red-400 mt-1">{errors.name}</p>}
          </div>
          <div>
            <label htmlFor={formId + '-username'} className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Username / Email")}</label>
            <input id={formId + '-username'} value={form.username} onChange={e => set('username', e.target.value)} placeholder={tr("e.g. admin@corp.com")}
              maxLength={500} className={inp(errors.username) + ' font-mono'} disabled={submitting} />
            {errors.username && <p className="text-[10px] text-red-400 mt-1">{errors.username}</p>}
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor={formId + '-password'} className="text-[11px] font-medium text-ink-secondary">
                 {tr("Password")} {initial ? '' : '*'}
              </label>
              <button type="button" onClick={() => setGeneratorOpen(true)} disabled={submitting}
                className="flex items-center gap-1 text-[10px] text-blue-400 hover:text-blue-300 transition-colors disabled:opacity-40">
                <RefreshCw size={10} />  {tr("Generate")} </button>
            </div>
            <div className="relative">
              <input id={formId + '-password'} required={!initial} aria-invalid={!!errors.password}
                aria-describedby={errors.password ? formId + '-password-error' : undefined} type={showPw ? 'text' : 'password'} value={form.password} onChange={e => set('password', e.target.value)}
                placeholder={initial ? tr("Leave blank to keep current password") : tr("Enter or generate a password")}
                maxLength={10000} className={inp(errors.password) + ' font-mono pr-10'} disabled={submitting} />
              <button type="button" aria-label={tr(showPw ? 'Hide password' : 'Show password')} onClick={() => setShowPw(!showPw)} disabled={submitting} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-secondary transition-colors disabled:opacity-40">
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
            {errors.password && <p id={formId + '-password-error'} role="alert" className="text-[10px] text-red-400 mt-1">{errors.password}</p>}
          </div>
          <div>
            <label htmlFor={formId + '-category'} className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Category")}</label>
            <div className="relative">
              <select id={formId + '-category'} value={form.category} onChange={e => set('category', e.target.value)} className={inp() + ' appearance-none pr-8'} disabled={submitting}>
                {!PASSWORD_CATEGORIES.includes(form.category) && <option value={form.category}>{tr(form.category)}</option>}
                {PASSWORD_CATEGORIES.map(c => <option key={c} value={c}>{tr(c)}</option>)}
              </select>
              <ChevronDown size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
            </div>
          </div>
          {allowFolderChange && <FolderPicker value={form.folderId} onChange={value => set('folderId', value)}
            folders={folders} busy={submitting} label={tr('Password folder')} />}
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Tags")}</label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {form.tags.map(t => (
                <span key={t} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-navy-700 border border-edge-subtle text-[11px] text-ink-secondary font-mono">
                  {t}<button type="button" aria-label={tr('Remove tag {{tag}}', { tag: t })} onClick={() => set('tags', form.tags.filter(x => x !== t))} disabled={submitting} className="text-ink-muted hover:text-red-400 transition-colors ml-0.5">×</button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input aria-label={tr('Add tag…')} value={tagInput} onChange={e => setTagInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTag() } }}
                placeholder={tr("Add tag…")} maxLength={100} className={inp() + ' flex-1'} disabled={submitting} />
              <button type="button" aria-label={tr('Add tag')} onClick={addTag} disabled={submitting} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-ink-secondary text-xs hover:bg-navy-600 transition-colors disabled:opacity-40"><Tag size={11} /></button>
            </div>
          </div>
          <div>
            <label htmlFor={formId + '-notes'} className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Notes")}</label>
            <textarea id={formId + '-notes'} value={form.notes} onChange={e => set('notes', e.target.value)} rows={3} placeholder={tr("Any notes…")}
              maxLength={100000} className={inp() + ' resize-none leading-relaxed'} disabled={submitting} />
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.starred} onChange={event => set('starred', event.target.checked)} disabled={submitting} />
            {tr('Add to favorites')}
          </label>
          {saveError && <p role="alert" className="text-red-400">{tr('Failed to save password')}</p>}
        </form>
    </PasswordDialog>
    {generatorOpen && <PasswordGeneratorDialog onClose={() => setGeneratorOpen(false)} onUse={password => {
      set('password', password)
      setGeneratorOpen(false)
    }} />}
  </>)
}

// ─── Detail Panel ─────────────────────────────────────────────────────────────

function PasswordDetail({ selected, onEdit, onDelete }: {
  selected: PasswordEntry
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
      if (!await copyText(text)) {
        toast(tr('Failed to copy to clipboard'), 'error')
        return
      }
      setCopied(which)
      setTimeout(() => setCopied(null), 1800)
    } catch { toast(tr('Failed to copy to clipboard'), 'error') }
  }

  const copyPassword = () => copy(
    revealed?.id === selected.id ? revealed.value : ensureRevealed(false),
    'pass',
  )

  return (
    <div>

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
          <button aria-label={tr(selected.starred ? "Unstar" : "Star")} disabled={!canWrite('passwords', selected.id)} onClick={() => { void toggleStarPassword(selected.id).catch(() => {}) }}
            className={`p-2 rounded-lg border transition-all ${selected.starred ? 'bg-yellow-500/10 border-yellow-500/30 text-yellow-400' : 'bg-navy-800 border-edge-default text-ink-muted hover:text-yellow-400'}`}>
            <Star size={13} fill={selected.starred ? 'currentColor' : 'none'} />
          </button>
          <button aria-label={tr("Edit")} disabled={!canWrite('passwords', selected.id)} onClick={onEdit} className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-navy-800 border border-edge-default text-ink-secondary text-xs hover:border-edge-strong transition-colors disabled:opacity-40">
            <Edit2 size={12} /><span className="hidden sm:inline">{tr("Edit")}</span>
          </button>
          <button aria-label={tr('Move to trash')} disabled={!canWrite('passwords', selected.id)} onClick={onDelete} className="p-2 rounded-lg bg-navy-800 border border-edge-default text-ink-muted hover:text-red-400 hover:border-red-500/30 transition-all disabled:opacity-40">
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
            <button type="button" aria-label={tr("Copy username")} data-context-action={tr("Copy username")} onClick={() => copy(selected.username, 'user')} title={tr("Copy username")}
              disabled={!selected.username}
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
            <button type="button" aria-label={tr("Copy password")} data-context-action={tr("Copy password")} onClick={copyPassword} disabled={revealing} title={tr("Copy password")}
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
  return currentOrg ? <PasswordVaultWorkspace key={currentOrg.id} organizationId={currentOrg.id} /> : null
}

const iconButton = 'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-edge-default text-ink-secondary hover:bg-navy-700 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-40'
const tileClass = 'relative min-w-0 rounded-xl border border-edge-subtle bg-navy-800 p-4 hover:border-edge-strong focus-within:border-blue-400'
const tileOpen = 'min-w-0 flex-1 text-left after:absolute after:inset-0 after:rounded-xl focus-visible:outline-2 focus-visible:outline-blue-400'
const isVaultBackground = (target: EventTarget | null) =>
  target instanceof Element && !target.closest('[data-context-item], button, input, select, textarea, a')

function openBackgroundMenu(element: HTMLElement, clientX: number, clientY: number) {
  element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }))
}

function FolderPicker({ folders, value, onChange, label, busy, excludeId }: {
  folders: PasswordFolder[]
  value: string | null
  onChange: (value: string | null) => void
  label: string
  busy?: boolean
  excludeId?: string
}) {
  return <label className="block space-y-1">
    <span className="text-ink-secondary">{label}</span>
    <select className={passwordInput} value={value ?? ''} disabled={busy} onChange={event => onChange(event.target.value || null)}>
      <option value="">{tr('Vault root')}</option>
      {folderOptions(folders, excludeId).map(folder => <option key={folder.id} value={folder.id}>{folder.label}</option>)}
    </select>
  </label>
}

function PasswordTile({ entry, checked, toggle, path, onOpen, onEdit, onDelete, onMove, bindDrag, dragging }: {
  entry: PasswordEntry
  checked: boolean
  toggle: () => void
  path?: string
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
  onMove: (item: VaultItem) => void
  bindDrag: ReturnType<typeof useVaultDrag>['bindings']
  dragging: boolean
}) {
  const { canWrite, revealPassword, toggleStarPassword, toast } = useApp()
  const menu = useContextActions()
  const [copying, setCopying] = useState(false)
  const writable = canWrite('passwords', entry.id)
  const item: VaultItem = { kind: 'password', id: entry.id, name: entry.name, parentId: entry.folderId ?? null }
  const copy = async (secret: boolean) => {
    if (secret && copying) return
    if (secret) setCopying(true)
    try {
      const value = secret ? revealPassword(entry.id).catch(() => null) : entry.username
      if (await copyText(value)) toast(tr('Copied to clipboard'))
    } catch {
      toast(tr('Failed to copy to clipboard'), 'error')
    } finally {
      if (secret) setCopying(false)
    }
  }
  const star = () => { void toggleStarPassword(entry.id).catch(() => {}) }
  const starLabel = tr(entry.starred ? 'Unstar' : 'Star')
  const usernameLabel = tr('Copy username')
  const passwordLabel = tr('Copy password')
  return <li data-context-native-selected={checked || undefined} {...contextItem('passwords', entry.id, entry.name)} className={tileClass + (dragging ? ' opacity-60' : '')}>
    <div className="flex items-start gap-3">
      {writable && <input type="checkbox" className="relative z-10 mt-3 size-4 shrink-0 accent-blue-500" aria-label={tr('Select {{name}}', { name: entry.name })}
        data-context-toggle-native="" checked={checked} onChange={toggle} />}
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-400">
        <KeyRound size={17} aria-hidden="true" />
      </span>
      <button type="button" className={tileOpen} onClick={onOpen} aria-haspopup="dialog"
        {...(writable ? bindDrag(item) : {})}>
        <span className="block truncate text-sm font-semibold text-ink-primary" title={entry.name}><RecordIndex index={entry.sortIndex} />{entry.name}</span>
        <span className="mt-1 block truncate text-xs text-ink-muted" title={entry.username}>{entry.username || tr('No username')}</span>
      </button>
      {entry.starred && <Star size={14} className="mt-1 shrink-0 fill-yellow-400 text-yellow-400" aria-label={tr('Starred')} />}
    </div>
    {path && <p className="mt-2 truncate text-xs text-ink-muted" title={path}>{path}</p>}
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
      <span className="min-w-0 truncate text-xs text-ink-muted">{tr(entry.category)}</span>
      <div className="relative z-10 ml-auto flex gap-1">
        <button type="button" className={iconButton} title={usernameLabel} aria-label={usernameLabel}
          data-context-action={usernameLabel} disabled={!entry.username} onClick={() => void copy(false)}>
          <UserRound size={15} aria-hidden="true" />
        </button>
        <button type="button" className={iconButton} title={passwordLabel} aria-label={passwordLabel}
          data-context-action={passwordLabel} disabled={copying} onClick={() => void copy(true)}>
          {copying ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
        </button>
        <button type="button" className={iconButton} title={tr('Item actions')} aria-label={tr('Item actions')} aria-haspopup="menu"
          onClick={event => menu(event, [
            { label: tr('Details'), run: onOpen },
            ...(entry.username ? [{ label: usernameLabel, run: () => void copy(false) }] : []),
            ...(!copying ? [{ label: passwordLabel, run: () => void copy(true) }] : []),
            ...(writable ? [
              { label: tr('Edit'), run: onEdit },
              { label: tr('Move to folder'), run: () => onMove(item) },
              { label: starLabel, run: star },
              { label: tr('Move to trash'), run: onDelete, danger: true },
            ] : []),
          ], [{ resource: 'passwords', id: entry.id, name: entry.name }])}>
          <Ellipsis size={17} aria-hidden="true" />
        </button>
        {writable && <VaultDragHandle item={item} bindDrag={bindDrag} onMove={onMove} />}
      </div>
    </div>
    <ContextCommand label={tr('Details')} run={onOpen} />
    {writable && <>
      <ContextCommand label={tr('Edit')} run={onEdit} />
      <ContextCommand label={tr('Move to folder')} run={() => onMove(item)} />
      <ContextCommand label={starLabel} run={star} />
      <ContextCommand label={tr('Move to trash')} danger run={onDelete} />
    </>}
  </li>
}

function VaultDragHandle({ item, bindDrag, onMove }: {
  item: VaultItem
  bindDrag: ReturnType<typeof useVaultDrag>['bindings']
  onMove: (item: VaultItem) => void
}) {
  return <button type="button" className={iconButton + ' size-10 touch-none cursor-grab active:cursor-grabbing'}
    title={tr('Move to folder')} aria-label={tr('Move {{name}}', { name: item.name })} aria-haspopup="dialog"
    onClick={() => onMove(item)} {...bindDrag(item, true)}>
    <GripVertical size={17} aria-hidden="true" />
  </button>
}

type VaultDialog =
  | { kind: 'bulkTrash'; ids: string[] }
  | { kind: 'add' | 'import' | 'createFolder' }
  | { kind: 'move'; item: VaultItem }
  | { kind: 'details' | 'edit' | 'deletePassword'; id: string }
  | { kind: 'renameFolder' | 'deleteFolder'; folder: PasswordFolder }

function PasswordVaultWorkspace({ organizationId }: { organizationId: string }) {
  useLocale()
  const { passwords, isLoading, addPassword, updatePassword, deletePassword, canRead, canWrite,
    importPasswords, reloadPasswords, toast } = useApp()
  const menu = useContextActions()
  const location = useWorkspaceLocation()
  const folderId = location.searchParams.get('folder')
  const inTrash = location.searchParams.get('trash') === '1'
  const detailsId = inTrash ? null : location.searchParams.get('password')
  const [folders, setFolders] = useState<PasswordFolder[]>([])
  const [foldersReady, setFoldersReady] = useState(false)
  const [trashEntries, setTrashEntries] = useState<PasswordEntry[] | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [localDialog, setDialog] = useState<VaultDialog | null>(null)
  const [busy, setBusy] = useState(false)
  const [restoring, setRestoring] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [dialogError, setDialogError] = useState('')
  const [reload, setReload] = useState(0)
  const vaultRegion = useRef<HTMLElement>(null)
  const backgroundTouch = useRef<{ timer: number; x: number; y: number } | null>(null)
  const stopBackgroundPress = useCallback(() => {
    if (!backgroundTouch.current) return
    window.clearTimeout(backgroundTouch.current.timer)
    backgroundTouch.current = null
  }, [])
  useEffect(() => stopBackgroundPress, [location.href, stopBackgroundPress])
  useEffect(() => {
    vaultRegion.current?.closest('.workspace-main')?.scrollTo({ top: 0 })
  }, [folderId, inTrash])
  const [marked, setMarked] = useState<string[]>([])
  const [lastLocation, setLastLocation] = useState(location.href)
  if (lastLocation !== location.href) {
    setLastLocation(location.href)
    setMarked([])
    setDialog(null)
    setTrashEntries(null)
    if (new URL(lastLocation).searchParams.get('folder') !== folderId || inTrash) {
      setQuery('')
      setCategory('')
    }
  }
  const dialog = (lastLocation === location.href ? localDialog : null) ??
    (detailsId ? { kind: 'details', id: detailsId } as const : null)
  const writable = canWrite('passwords')
  const canBrowseFolders = canRead('passwords', MODULE_ID)
  const moving = useRef(false)

  useEffect(() => {
    let active = true
    passwordsApi.folders(organizationId).then(result => {
      if (active) { setFolders(result); setFoldersReady(true) }
    }).catch(() => { if (active) setError('Could not load password folders.') })
    return () => { active = false }
  }, [organizationId, reload])

  useEffect(() => {
    if (!inTrash) return
    let active = true
    passwordsApi.trash(organizationId).then(items => {
      if (active) setTrashEntries(items)
    }).catch(() => { if (active) setError('Could not load password trash.') })
    return () => { active = false }
  }, [inTrash, organizationId, reload])

  const byId = useMemo(() => new Map(folders.map(folder => [folder.id, folder])), [folders])
  const currentFolder = folderId ? byId.get(folderId) : undefined
  const currentId = currentFolder?.id ?? null
  const path = folderTrail(byId, currentId)
  const term = query.trim().toLocaleLowerCase()
  const matches = (value: string) => value.toLocaleLowerCase().includes(term)
  const children = folders.filter(folder => folder.parentId === currentId && matches(folder.name))
    .sort((a, b) => a.name.localeCompare(b.name))
  const categories = [...new Set(passwords.map(entry => entry.category).filter(Boolean))]
    .sort((a, b) => tr(a).localeCompare(tr(b)))
  const activeCategory = categories.includes(category) ? category : ''
  const entries = passwords.filter(entry =>
    (term || (entry.folderId ?? null) === currentId) && (!activeCategory || activeCategory === entry.category) &&
    [entry.name, entry.username, tr(entry.category), ...entry.tags].some(matches),
  )
  const selected = dialog && 'id' in dialog ? passwords.find(entry => entry.id === dialog.id) : undefined
  const show = (next: VaultDialog | null) => {
    setDialogError('')
    if (next?.kind === 'details') {
      setDialog(null)
      openWorkspacePanel('password', next.id)
    } else setDialog(next)
  }
  const selectable = entries.filter(e => canWrite('passwords', e.id)).map(e => e.id)
  const markedIds = selectable.filter(id => marked.includes(id))
  const showMove = (item: VaultItem) => show({ kind: 'move', item })
  const goTo = (id: string | null) => {
    updateWorkspaceParams({ org: organizationId, folder: id, trash: null, password: null })
    setQuery(''); setCategory('')
    if (foldersReady) setError('')
  }

  const canMove = (item: VaultItem, destination: string | null) => {
    if (destination === item.parentId || (destination !== null && !byId.has(destination))) return false
    if (item.kind === 'password') return canWrite('passwords', item.id) && (destination === null || canBrowseFolders)
    return writable && !folderTrail(byId, destination).some(folder => folder.id === item.id)
  }

  async function moveItem(item: VaultItem, destination: string | null) {
    if (moving.current || !canMove(item, destination)) return
    moving.current = true
    try {
      if (item.kind === 'folder') {
        const moved = await passwordsApi.moveFolder(organizationId, item.id, destination)
        setFolders(previous => previous.map(folder => folder.id === moved.id ? moved : folder))
      } else {
        await passwordsApi.move(item.id, destination)
        try { await reloadPasswords() } catch { setError('Failed to reload passwords') }
      }
      toast(tr('Moved “{{name}}” to {{folder}}', { name: item.name, folder: byId.get(destination ?? '')?.name ?? tr('Vault root') }))
    } finally { moving.current = false }
  }

  const { drag, bindings } = useVaultDrag((item, destination) => {
    setError('')
    void moveItem(item, destination).catch(error => {
      setError(error instanceof Error ? error.message : 'Could not move item.')
    })
  }, canMove, location.href)
  const dropClass = (destination: string | null) => drag && drag.target === destination
    ? ' !border-blue-400 bg-blue-500/15 ring-2 ring-blue-400/50' : ''
  const parentId = currentFolder?.parentId ?? null
  const backgroundMenu = [
    { label: tr('Add Password'), run: () => show({ kind: 'add' }) },
    { label: tr('New folder'), run: () => show({ kind: 'createFolder' }) },
  ]

  async function submit(action: () => Promise<void>, fallback: string) {
    setBusy(true)
    setDialogError('')
    try {
      await action()
      show(null)
    } catch (failure) {
      setDialogError(failure instanceof Error && failure.message ? failure.message : fallback)
    } finally {
      setBusy(false)
    }
  }

  async function deleteFolder(folder: PasswordFolder, destination: string | null) {
    await passwordsApi.deleteFolder(organizationId, folder.id, destination)
    if (currentId === folder.id) goTo(destination)
    setFolders(previous => previous.filter(item => item.id !== folder.id)
      .map(item => item.parentId === folder.id ? { ...item, parentId: destination } : item))
    setReload(value => value + 1)
    try { await reloadPasswords() } catch { setError('Failed to reload passwords') }
  }

  async function restore(entry: PasswordEntry) {
    setRestoring(entry.id)
    setError('')
    try {
      await passwordsApi.restore(entry.id)
      setTrashEntries(previous => previous?.filter(item => item.id !== entry.id) ?? [])
      toast(tr('Password restored'))
      try { await reloadPasswords() } catch { setError('Failed to reload passwords') }
    } catch {
      setError('Could not restore password.')
      setReload(value => value + 1)
    } finally {
      setRestoring(null)
    }
  }

  const folderActions = (folder: PasswordFolder) => [
    { label: tr('Rename folder'), run: () => show({ kind: 'renameFolder', folder }) },
    { label: tr('Move to folder'), run: () => showMove({ kind: 'folder', ...folder }) },
    { label: tr('Delete folder'), run: () => show({ kind: 'deleteFolder', folder }), danger: true },
  ]

  return <>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <h1 className="workspace-title">{tr('Password Vault')}</h1>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={passwordDialogButton} aria-pressed={inTrash} onClick={() => {
          if (inTrash) { goTo(currentId); return }
          setTrashEntries(null); setError(''); updateWorkspaceParams({ org: organizationId, trash: '1', password: null })
        }}><Trash2 size={15} aria-hidden="true" />{tr('Trash')}</button>
        {!inTrash && writable && foldersReady && <>
          <button type="button" className={passwordDialogButton} onClick={() => show({ kind: 'import' })}>
            <Upload size={15} aria-hidden="true" />{tr('Import')}
          </button>
          <button type="button" className={passwordDialogButton} onClick={() => show({ kind: 'createFolder' })}>
            <FolderPlus size={15} aria-hidden="true" />{tr('New folder')}
          </button>
          <button type="button" className={passwordDialogPrimary} onClick={() => show({ kind: 'add' })}>
            <Plus size={15} aria-hidden="true" />{tr('Add entry')}
          </button>
        </>}
      </div>
    </header>

    {error && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-400">
      <span>{tr(error)}</span>
      <button type="button" className={passwordDialogButton} onClick={() => {
        setError(''); setReload(value => value + 1)
        void reloadPasswords().catch(() => setError('Failed to reload passwords'))
      }}>{tr('Retry')}</button>
    </div>}

    {inTrash ? <section ref={vaultRegion} className="space-y-4 rounded-xl border border-edge-subtle bg-navy-900/50 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{tr('Trash')}</h2>
          <p className="mt-1 text-sm text-ink-muted">{tr('Deleted passwords can be restored for 7 days.')}</p>
        </div>
        <button type="button" className={passwordDialogButton} onClick={() => goTo(currentId)}>{tr('Back to vault')}</button>
      </div>
      {!trashEntries && !error && <p role="status" className="text-sm text-ink-muted">{tr('Loading…')}</p>}
      {trashEntries?.length === 0 && <p className="py-5 text-sm text-ink-muted">{tr('Trash is empty.')}</p>}
      {!!trashEntries?.length && <ul className="divide-y divide-edge-subtle">
        {trashEntries.map(entry => <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="break-words text-sm font-medium">{entry.name}</p>
            {entry.deletedAt && <p className="text-xs text-ink-muted">{tr('Restorable until {{date}}', {
              date: new Date(Date.parse(entry.deletedAt) + 7 * 86400000).toLocaleString(),
            })}</p>}
          </div>
          {canWrite('passwords', entry.id) && <button type="button" className={passwordDialogButton}
            disabled={restoring !== null} onClick={() => void restore(entry)}>
            {restoring === entry.id ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <RotateCcw size={14} aria-hidden="true" />}
            {tr('Restore')}
          </button>}
        </li>)}
      </ul>}
    </section> : <section ref={vaultRegion} className="min-h-64 flex-1 space-y-5 rounded-xl border border-edge-subtle bg-navy-900/50 p-4 sm:p-5"
      tabIndex={writable ? 0 : -1} aria-label={tr('Password Vault')}
      onContextMenu={event => {
        stopBackgroundPress()
        if (writable && foldersReady && isVaultBackground(event.target)) menu(event, backgroundMenu)
      }}
      onPointerDown={event => {
        stopBackgroundPress()
        if (!event.isPrimary || event.pointerType !== 'touch' || !writable || !foldersReady || !isVaultBackground(event.target)) return
        const { currentTarget, clientX, clientY } = event
        backgroundTouch.current = { x: clientX, y: clientY, timer: window.setTimeout(
          () => openBackgroundMenu(currentTarget, clientX, clientY), 550,
        ) }
      }}
      onPointerMove={event => {
        const start = backgroundTouch.current
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) stopBackgroundPress()
      }}
      onPointerUp={stopBackgroundPress} onPointerCancel={stopBackgroundPress} onPointerLeave={stopBackgroundPress}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || !writable || !foldersReady ||
          !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return
        event.preventDefault()
        const bounds = event.currentTarget.getBoundingClientRect()
        openBackgroundMenu(event.currentTarget, bounds.left + 12, bounds.top + 12)
      }}>
      {drag && currentFolder && canMove(drag.item, parentId) && <div
        data-vault-drop={parentId ?? ''} data-vault-parent=""
        className={'sticky top-0 z-30 flex min-h-12 items-center gap-2 rounded-lg border border-dashed border-blue-400/60 bg-navy-800 px-3 text-sm text-ink-primary' + dropClass(parentId)}>
        <CornerLeftUp size={17} aria-hidden="true" />
        {tr('Move to parent folder')} · {byId.get(parentId ?? '')?.name ?? tr('Vault root')}
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={tr('Password folders')} className="min-w-0">
          <ol className="flex flex-wrap items-center gap-1 text-sm">
            <li data-vault-drop="" className={'rounded-md' + dropClass(null)}><button type="button" className="flex items-center gap-2 rounded-md p-1 text-ink-secondary hover:text-ink-primary"
              onClick={() => goTo(null)} aria-current={!currentId ? 'location' : undefined}>
              <FolderOpen size={16} aria-hidden="true" />{tr('Vault root')}
            </button></li>
            {path.map(folder => <li key={folder.id} data-vault-drop={folder.id} className={'flex min-w-0 items-center gap-1 rounded-md' + dropClass(folder.id)}>
              <ChevronRight size={13} className="shrink-0 text-ink-muted" aria-hidden="true" />
              <button type="button" className="min-w-0 truncate rounded-md p-1 hover:text-blue-400" title={folder.name}
                aria-current={folder.id === currentId ? 'location' : undefined} onClick={() => goTo(folder.id)}>{folder.name}</button>
            </li>)}
            {currentFolder && writable && <li><button type="button" className={iconButton} aria-label={tr('Folder actions')}
              aria-haspopup="menu" onClick={event => menu(event, folderActions(currentFolder))}>
              <Ellipsis size={16} aria-hidden="true" />
            </button></li>}
          </ol>
        </nav>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <label className="relative min-w-0 flex-1 sm:w-56">
            <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
            <input type="search" value={query} onChange={event => { setMarked([]); setQuery(event.target.value) }} aria-label={tr('Search passwords')}
              placeholder={tr('Search passwords')} className={passwordInput + ' pl-8'} />
          </label>
          <select aria-label={tr('Category')} className="min-h-9 min-w-0 max-w-40 rounded-lg border border-edge-default bg-navy-800 px-2 text-xs"
            value={activeCategory} onChange={event => { setMarked([]); setCategory(event.target.value) }}>
            <option value="">{tr('All categories')}</option>
            {categories.map(value => <option key={value} value={value}>{tr(value)}</option>)}
          </select>
        </div>
      </div>
      {!error && (isLoading || !foldersReady) && <p role="status" className="text-sm text-ink-muted">{tr('Loading…')}</p>}
      {!isLoading && foldersReady && <>
        {children.length > 0 && <section>
          <h2 className="mb-2 text-sm font-semibold">{tr('Folders')}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {children.map(folder => <li key={folder.id} data-vault-drop={folder.id}
              className={tileClass + ' flex items-center gap-2' + dropClass(folder.id) + (drag?.item.id === folder.id ? ' opacity-60' : '')}
              {...contextItem('password-folders', folder.id, folder.name, { link: false })}>
              <Folder size={22} className="shrink-0 fill-amber-400/15 text-amber-400" aria-hidden="true" />
              <button type="button" className={tileOpen + ' truncate py-2 text-sm font-medium'} title={folder.name}
                {...(writable ? bindings({ kind: 'folder', ...folder }) : {})}
                onClick={() => goTo(folder.id)}>{folder.name}</button>
              <ContextCommand label={tr('Open folder')} run={() => goTo(folder.id)} />
              {writable && <>
                <button type="button" className={iconButton + ' relative z-10'} aria-label={tr('Folder actions')}
                  aria-haspopup="menu" onClick={event => menu(event, folderActions(folder))}><Ellipsis size={17} aria-hidden="true" /></button>
                <span className="relative z-10"><VaultDragHandle item={{ kind: 'folder', ...folder }} bindDrag={bindings} onMove={showMove} /></span>
                {folderActions(folder).map(action => <ContextCommand key={action.label} {...action} />)}
              </>}
            </li>)}
          </ul>
        </section>}
        {entries.length > 0 && <section>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-semibold">{tr('Passwords')}</h2>
            {!!selectable.length && <label className="flex items-center gap-2 text-xs text-ink-secondary">
              <input type="checkbox" className="size-4 accent-blue-500" checked={markedIds.length === selectable.length}
                onChange={e => setMarked(e.target.checked ? selectable : [])} />{tr('Select all')}
            </label>}
            {!!markedIds.length && <>
              <button type="button" className="text-xs text-ink-secondary hover:underline" data-context-clear-native="" onClick={() => setMarked([])}>{tr('Clear selection')}</button>
              <button type="button" data-context-bulk-action="passwords" data-context-bulk-count={markedIds.length}
                data-context-action={tr('Move selected passwords to trash')} disabled={busy}
                className="ml-auto rounded-lg border border-red-500/30 px-3 py-2 text-xs text-red-400 hover:bg-red-500/10"
                onClick={() => show({ kind: 'bulkTrash', ids: markedIds })}>{tr('Move selected passwords to trash')} ({markedIds.length})</button>
            </>}
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {entries.map(entry => <PasswordTile key={entry.id} entry={entry} checked={markedIds.includes(entry.id)}
              toggle={() => setMarked(markedIds.includes(entry.id) ? markedIds.filter(id => id !== entry.id) : [...markedIds, entry.id])} path={term ? folderTrail(byId, entry.folderId)
              .map(folder => folder.name).join(' / ') || tr('Vault root') : undefined}
              onOpen={() => show({ kind: 'details', id: entry.id })}
              onEdit={() => show({ kind: 'edit', id: entry.id })}
              onDelete={() => show({ kind: 'deletePassword', id: entry.id })}
              onMove={showMove} bindDrag={bindings} dragging={drag?.item.id === entry.id} />)}
          </ul>
        </section>}
        {children.length === 0 && entries.length === 0 && <div className="grid justify-items-center gap-2 py-12 text-center">
          <FolderOpen size={28} className="text-ink-muted" aria-hidden="true" />
          <p className="text-sm text-ink-secondary">{tr(term || activeCategory ? 'No matching passwords.' : 'This folder is empty.')}</p>
          {!term && !activeCategory && writable && <button type="button" className={passwordDialogButton}
            onClick={() => show({ kind: 'add' })}>{tr('Add entry')}</button>}
        </div>}
      </>}
    </section>}

    {drag && createPortal(<div aria-hidden="true" className="pointer-events-none fixed z-[110] max-w-48 truncate rounded-lg border border-blue-400/60 bg-navy-800 px-3 py-2 text-xs text-ink-primary shadow-lg select-none"
      style={{ left: Math.max(0, Math.min(drag.x + 12, window.innerWidth - 196)), top: Math.max(0, Math.min(drag.y + 14, window.innerHeight - 36)) }}>
      {drag.item.name}
    </div>, document.body)}

    {dialog?.kind === 'details' && selected && <PasswordDialog title={tr('Password details')} wide
      onClose={() => closeWorkspacePanel('password')} footer={<button type="button" className={passwordDialogButton} onClick={() => closeWorkspacePanel('password')}>{tr('Close')}</button>}>
      <PasswordDetail key={selected.id} selected={selected} onEdit={() => show({ kind: 'edit', id: selected.id })}
        onDelete={() => show({ kind: 'deletePassword', id: selected.id })} />
    </PasswordDialog>}
    {dialog?.kind === 'import' && writable && <PasswordImportDialog
      onClose={() => show(null)} folders={folders} destinationId={currentId}
      loadVault={async () => {
        const [entries, freshFolders] = await Promise.all([reloadPasswords(), passwordsApi.folders(organizationId)])
        return { entries, folders: freshFolders }
      }}
      onImport={async items => { await importPasswords(items); setReload(value => value + 1) }}
      canReplace={id => canWrite('passwords', id)} />}
    {dialog?.kind === 'add' && writable && <PasswordForm folderId={currentId} folders={folders} allowFolderChange onClose={() => show(null)}
      onSave={async data => { if (data.password !== undefined) { await addPassword({ ...data, password: data.password }); show(null) } }} />}
    {dialog?.kind === 'edit' && selected && canWrite('passwords', selected.id) &&
      <PasswordForm initial={selected} folders={folders} allowFolderChange={writable} onClose={() => show({ kind: 'details', id: selected.id })}
        onSave={async data => { await updatePassword({ ...selected, ...data }); show({ kind: 'details', id: selected.id }) }} />}
    {dialog?.kind === 'bulkTrash' && <PasswordDialog title={tr('Move selected passwords to trash')} busy={busy} onClose={() => show(null)} footer={<>
      <button className={passwordDialogButton} disabled={busy} onClick={() => show(null)}>{tr('Cancel')}</button>
      <button className={passwordDialogPrimary} disabled={busy || dialog.ids.length > 1000} onClick={() => void submit(async () => {
        await passwordsApi.trashMany(organizationId, dialog.ids)
        setMarked([])
        await reloadPasswords()
      }, 'Failed to delete password')}>{tr('Move to trash')}</button>
    </>}>
      <p>{tr('Move {{count}} passwords to trash? You can restore them for 7 days.', { count: dialog.ids.length })}</p>
      <ul className="my-3 max-h-48 list-inside list-disc overflow-auto text-sm text-ink-secondary">
        {passwords.filter(p => dialog.ids.includes(p.id)).map(p => <li key={p.id} className="wrap-anywhere">{p.name}</li>)}
      </ul>
      {dialog.ids.length > 1000 && <p role="alert">{tr('Select at most 1000 passwords.')}</p>}
      {dialogError && <p role="alert" className="text-red-400">{tr(dialogError)}</p>}
    </PasswordDialog>}
    {dialog?.kind === 'deletePassword' && selected && canWrite('passwords', selected.id) &&
      <PasswordDialog title={tr('Move to trash')} busy={busy} onClose={() => show(null)} footer={<>
        <button type="button" className={passwordDialogButton} disabled={busy} onClick={() => show(null)}>{tr('Cancel')}</button>
        <button type="button" className={passwordDialogPrimary} disabled={busy}
          onClick={() => void submit(async () => {
            await deletePassword(selected.id)
            if (detailsId === selected.id) closeWorkspacePanel('password')
          }, 'Failed to delete password')}>{tr('Move to trash')}</button>
      </>}>
        <p>{tr('“{{name}}” can be restored for 7 days after deletion.', { name: selected.name })}</p>
        {dialogError && <p role="alert" className="text-red-400">{tr(dialogError)}</p>}
      </PasswordDialog>}
    {dialog?.kind === 'createFolder' && writable &&
      <FolderNameDialog busy={busy} error={dialogError} onClose={() => show(null)}
        onSave={name => submit(async () => {
          const created = await passwordsApi.createFolder(organizationId, name, currentId)
          setFolders(previous => [...previous, created])
          goTo(created.id)
        }, 'Could not save password folder.')} />}
    {dialog?.kind === 'renameFolder' && writable &&
      <FolderNameDialog folder={dialog.folder} busy={busy} error={dialogError} onClose={() => show(null)}
        onSave={name => submit(async () => {
          const renamed = await passwordsApi.renameFolder(organizationId, dialog.folder.id, name)
          setFolders(previous => previous.map(folder => folder.id === renamed.id ? renamed : folder))
        }, 'Could not save password folder.')} />}
    {dialog?.kind === 'deleteFolder' && writable &&
      <DeleteFolderDialog folder={dialog.folder} folders={folders} busy={busy} error={dialogError} onClose={() => show(null)}
        onDelete={destination => submit(() => deleteFolder(dialog.folder, destination), 'Could not delete password folder.')} />}
    {dialog?.kind === 'move' && <MoveVaultDialog item={dialog.item}
      folders={dialog.item.kind === 'folder' || canBrowseFolders ? folders : []}
      canMove={canMove} busy={busy} error={dialogError} onClose={() => show(null)}
      onMove={destination => submit(async () => {
        await moveItem(dialog.item, destination)
        requestAnimationFrame(() => vaultRegion.current?.focus({ preventScroll: true }))
      }, 'Could not move item.')} />}
  </>
}

function MoveVaultDialog({ item, folders, canMove, busy, error, onClose, onMove }: {
  item: VaultItem; folders: PasswordFolder[]; canMove: (item: VaultItem, destination: string | null) => boolean;
  busy: boolean; error: string; onClose: () => void; onMove: (destination: string | null) => void
}) {
  const [destination, setDestination] = useState(item.parentId)
  return <PasswordDialog title={tr('Move to folder')} busy={busy} onClose={onClose} footer={<>
    <button type="button" className={passwordDialogButton} disabled={busy} onClick={onClose}>{tr('Cancel')}</button>
    <button type="button" className={passwordDialogPrimary} disabled={busy || !canMove(item, destination)}
      onClick={() => onMove(destination)}>{tr('Move')}</button>
  </>}>
    <p className="break-words font-medium">{item.name}</p>
    <FolderPicker value={destination} onChange={setDestination} folders={folders} busy={busy}
      excludeId={item.kind === 'folder' ? item.id : undefined} label={tr('Destination folder')} />
    {error && <p role="alert" className="text-red-400">{tr(error)}</p>}
  </PasswordDialog>
}

function FolderNameDialog({ folder, busy, error, onClose, onSave }: {
  folder?: PasswordFolder; busy: boolean; error: string; onClose: () => void; onSave: (name: string) => void
}) {
  const [name, setName] = useState(folder?.name ?? '')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => { field.current?.focus() }, [])
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!busy && name.trim()) onSave(name.trim())
  }
  return <PasswordDialog title={tr(folder ? 'Rename folder' : 'New folder')} onClose={onClose} busy={busy} footer={<>
    <button type="button" className={passwordDialogButton} disabled={busy} onClick={onClose}>{tr('Cancel')}</button>
    <button type="submit" form="password-folder-name-form" className={passwordDialogPrimary} disabled={busy || !name.trim()}>
      <Check size={14} aria-hidden="true" />{tr('Save Changes')}
    </button>
  </>}>
    <form id="password-folder-name-form" onSubmit={submit}>
      <label className="block space-y-1">
        <span>{tr('Folder name')}</span>
        <input ref={field} className={passwordInput} value={name} onChange={event => setName(event.target.value)}
          required maxLength={200} disabled={busy} />
      </label>
      {error && <p role="alert" className="mt-2 text-red-400">{tr(error)}</p>}
    </form>
  </PasswordDialog>
}

function DeleteFolderDialog({ folder, folders, busy, error, onClose, onDelete }: {
  folder: PasswordFolder; folders: PasswordFolder[]; busy: boolean; error: string;
  onClose: () => void; onDelete: (destination: string | null) => void
}) {
  const [destination, setDestination] = useState<string | null>(null)
  return <PasswordDialog title={tr('Delete folder')} onClose={onClose} busy={busy} footer={<>
    <button type="button" className={passwordDialogButton} disabled={busy} onClick={onClose}>{tr('Cancel')}</button>
    <button type="button" className={passwordDialogPrimary} disabled={busy} onClick={() => onDelete(destination)}>{tr('Delete folder')}</button>
  </>}>
    <p>{tr('Delete “{{name}}” and move its passwords and subfolders to the selected destination.', { name: folder.name })}</p>
    <FolderPicker value={destination} onChange={setDestination} folders={folders} excludeId={folder.id} busy={busy} label={tr('Move contents to')} />
    {error && <p role="alert" className="text-red-400">{tr(error)}</p>}
  </PasswordDialog>
}
