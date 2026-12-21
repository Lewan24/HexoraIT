import { CommentCount, MentionField, Discussion, DiscussionButton } from './Discussion'
import TaskPhotos from './TaskPhotos'
import { photoIds } from '../lib/photoIds'
import { contextItem } from './ui/contextItems'
import { ContextDelete } from './ui/ContextCommand'
import AssetPicker from './AssetPicker'
import LinkedAsset from './LinkedAsset'
import RecordIndex from './RecordIndex'
import { tr, useLocale } from '../i18n'
import { useRef, useState } from 'react'
import { useTaskDrag, TASK_STATUSES } from '../lib/useTaskDrag'
import {
  Plus, X, Edit2, Trash2, Calendar,
  User, CheckSquare, Loader2, GripVertical, Search,
  FolderKanban, ChevronDown, Check, Layers
} from 'lucide-react'
import { useApp } from '../context/useApp'
import type { PhotoChange, Task, Priority, TaskStatus, Project } from '../api/types'
import { renderMarkdown, renderMarkdownCompact } from '../lib/markdown'
import { useWorkspaceCreate, useWorkspaceRecord } from '../lib/workspaceHistory'

const PRIORITIES: Priority[] = ['high', 'medium', 'low']
const STATUSES = TASK_STATUSES

const PRIORITY_CONFIG: Record<Priority, { cls: string; dot: string; label: string }> = {
  high:   { cls: 'text-red-400 bg-red-500/10 border-red-500/25',     dot: 'bg-red-400',    label: 'High' },
  medium: { cls: 'text-orange-400 bg-orange-500/10 border-orange-500/25', dot: 'bg-orange-400', label: 'Medium' },
  low:    { cls: 'text-green-400 bg-green-500/10 border-green-500/25',   dot: 'bg-green-400',  label: 'Low' },
}

const STATUS_CONFIG: Record<TaskStatus, { label: string; col: string }> = {
  'todo':       { label: 'To Do',       col: 'border-edge-subtle' },
  'in-progress': { label: 'In Progress', col: 'border-cyan-500/30' },
  'done':        { label: 'Done',        col: 'border-green-500/30' },
}

const PROJECT_COLORS = ['#2563eb', '#7c3aed', '#059669', '#dc2626', '#d97706', '#0891b2', '#be185d', '#374151']
const NO_PROJECT = '__none__'

function isOverdue(dueDate: string) {
  if (!dueDate || dueDate === '0001-01-01') return false
  return new Date(dueDate) < new Date()
}

const inp = (err?: string) =>
  `w-full px-3 py-2 rounded-lg bg-navy-700 border text-ink-primary text-xs placeholder:text-ink-muted focus:outline-none transition-colors disabled:opacity-50 ${err ? 'border-red-500/50 focus:border-red-500' : 'border-edge-default focus:border-blue-500'}`


function ProjectModal({ initial, onClose, onSave, onDelete }: {
  initial?: Project
  onClose: () => void
  onSave: (p: Omit<Project, 'id' | 'createdAt' | 'taskCount'>) => Promise<void>
  onDelete?: () => Promise<void>
}) {
  useLocale()
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [color, setColor] = useState(initial?.color ?? PROJECT_COLORS[0]!)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const submit = async () => {
    if (!name.trim()) { setError(tr("Name is required")); return }
    setSubmitting(true)
    try {
      await onSave({ name: name.trim(), description, color })
      onClose()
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !busy && onClose()}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative bg-navy-800 border border-edge-strong rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden" style={{ animation: 'modalIn 0.18s ease-out' }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-edge-subtle">
          <h2 className="text-sm font-semibold text-ink-primary">{initial ? tr("Edit Project") : tr("New Project")}</h2>
          <button onClick={() => !busy && onClose()} disabled={busy} className="p-1 rounded-md text-ink-muted hover:text-ink-primary hover:bg-navy-700 transition-colors disabled:opacity-40"><X size={14} /></button>
        </div>
        <div className="px-5 py-4 space-y-3.5">
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Name *")}</label>
            <input value={name} onChange={e => { setName(e.target.value); setError('') }} placeholder={tr("e.g. Network Overhaul Q3")} className={inp(error)} autoFocus disabled={busy} />
            {error && <p className="text-[10px] text-red-400 mt-1">{error}</p>}
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Description")}</label>
            <MentionField resource="projects" recordId={initial?.id} value={description} onChange={e => setDescription(e.target.value)} rows={2} placeholder={tr("Optional")} className={inp() + ' resize-none'} disabled={busy} />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-2">{tr("Color")}</label>
            <div className="flex gap-2 flex-wrap">
              {PROJECT_COLORS.map(c => (
                <button key={c} onClick={() => !busy && setColor(c)} className="w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all"
                  style={{ backgroundColor: c, borderColor: color === c ? '#fff' : 'transparent' }}>
                  {color === c && <Check size={10} className="text-white" />}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between px-5 py-4 border-t border-edge-subtle bg-navy-900/40">
          {initial && onDelete ? (
            confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-ink-muted">{tr("Delete project? Tasks stay, unassigned.")}</span>
                <button onClick={handleDelete} disabled={deleting} className="text-[11px] text-red-400 hover:text-red-300 font-medium disabled:opacity-50">{tr("Yes")}</button>
                <button onClick={() => setConfirmDelete(false)} disabled={deleting} className="text-[11px] text-ink-muted disabled:opacity-50">{tr("No")}</button>
              </div>
            ) : (
              <button onClick={() => setConfirmDelete(true)} disabled={busy} className="flex items-center gap-1.5 text-xs text-ink-muted hover:text-red-400 transition-colors disabled:opacity-40">
                <Trash2 size={12} />  {tr("Delete")} </button>
            )
          ) : <div />}
          <div className="flex gap-2">
            <button onClick={() => !busy && onClose()} disabled={busy} className="px-3.5 py-1.5 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs border border-edge-default transition-colors disabled:opacity-40">{tr("Cancel")}</button>
            <button onClick={submit} disabled={busy} className="px-3.5 py-1.5 rounded-lg text-white text-xs font-medium transition-all active:scale-95 disabled:opacity-60 flex items-center gap-1.5" style={{ backgroundColor: color }}>
              {submitting && <Loader2 size={11} className="animate-spin" />}
              {submitting ? tr("Saving…") : initial ? tr("Save Changes") : tr("Create Project")}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function TaskModal({ initial, projects, defaultProjectId, assetId, onClose, onSave, onDelete }: {
  assetId?: string
  initial?: Task
  projects: Project[]
  defaultProjectId?: string
  onClose: () => void
  onSave: (t: Omit<Task, 'id' | 'createdAt'>) => Promise<void>
  onDelete?: () => Promise<void>
}) {
  useLocale()
  const [photoChanges, setPhotos] = useState<PhotoChange[]>([])
  const [preparing, setPreparing] = useState(false)
  const [assetIds, setAssetIds] = useState(initial?.assetIds ?? (assetId ? [assetId] : []))
  const [form, setForm] = useState({
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    priority: initial?.priority ?? 'medium' as Priority,
    status: initial?.status ?? 'todo' as TaskStatus,
    assignee: initial?.assignee ?? '',
    dueDate: initial?.dueDate ?? '',
    tags: initial?.tags.join(', ') ?? '',
    projectId: initial?.projectId ?? defaultProjectId ?? '',
  })
  const [descPreview, setDescPreview] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const set = (k: string, v: string) => { setForm(f => ({ ...f, [k]: v })); setErrors(e => ({ ...e, [k]: '' })) }

  const submit = async () => {
    const e: Record<string, string> = {}
    if (!form.title.trim()) e.title = tr("Required")
    setErrors(e)
    if (Object.keys(e).length || submitting) return
    setSubmitting(true)
    try {
      await onSave({
        title: form.title.trim(),
        description: form.description.trim(),
        photoIds: photoIds(initial?.photoIds, photoChanges), photoChanges,
        priority: form.priority,
        status: form.status,
        assignee: form.assignee.trim(),
        dueDate: form.dueDate,
        tags: form.tags.split(',').map(t => t.trim()).filter(Boolean),
        assetIds,
        projectId: form.projectId || undefined,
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

  const busy = preparing || submitting || deleting

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !busy && onClose()}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative bg-navy-800 border border-edge-strong rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
        style={{ animation: 'modalIn 0.18s ease-out' }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-edge-subtle">
          <div>
            <h2 className="text-sm font-semibold text-ink-primary">{initial ? tr("Edit Task") : tr("Add Task")}</h2>
            <p className="text-[11px] text-ink-muted mt-0.5">{tr("IT task or action item")}</p>
          </div>
          <button onClick={() => !busy && onClose()} disabled={busy} className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-navy-700 transition-colors disabled:opacity-40"><X size={14} /></button>
        </div>
        <div className="px-6 py-5 space-y-4 max-h-[65vh] overflow-y-auto">
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Title *")}</label>
            <input value={form.title} onChange={e => set('title', e.target.value)} placeholder={tr("e.g. Replace firewall firmware")} className={inp(errors.title)} autoFocus disabled={busy} />
            {errors.title && <p className="text-[10px] text-red-400 mt-1">{errors.title}</p>}
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Project")}</label>
            <select value={form.projectId} onChange={e => set('projectId', e.target.value)} className={inp()} disabled={busy}>
              <option value="">{tr("No Project")}</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <TaskPhotos taskId={initial?.id} ids={initial?.photoIds} changes={photoChanges} onChange={setPhotos} onBusy={setPreparing} disabled={busy}/>
          <AssetPicker assetIds={assetIds} setAssetIds={setAssetIds} busy={busy} />
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[11px] font-medium text-ink-secondary">{tr("Description")}</label>
              <div className="flex items-center gap-1 bg-navy-900 border border-edge-default rounded-md p-0.5">
                <button type="button" onClick={() => setDescPreview(false)} disabled={busy}
                  className={`px-2 py-0.5 rounded text-[10px] transition-colors ${!descPreview ? 'bg-navy-600 text-ink-primary' : 'text-ink-muted hover:text-ink-secondary'}`}>
                   {tr("Edit")} </button>
                <button type="button" onClick={() => setDescPreview(true)} disabled={busy}
                  className={`px-2 py-0.5 rounded text-[10px] transition-colors ${descPreview ? 'bg-navy-600 text-ink-primary' : 'text-ink-muted hover:text-ink-secondary'}`}>
                   {tr("Preview")} </button>
              </div>
            </div>
            {descPreview ? (
              <div className="w-full min-h-[80px] px-3 py-2.5 rounded-lg bg-navy-700 border border-edge-default overflow-y-auto max-h-40">
                {form.description.trim() ? (
                  <div className="space-y-0.5">{renderMarkdown(form.description)}</div>
                ) : (
                  <p className="text-xs text-ink-muted italic">{tr("Nothing to preview yet.")}</p>
                )}
              </div>
            ) : (
              <>
                <MentionField resource="tasks" recordId={initial?.id} value={form.description} onChange={e => set('description', e.target.value)} rows={4}
                  placeholder={tr("Optional details about this task…\n\n- [ ] Checklist item\n- Bullet point\n**bold** and `code`")}
                  className={inp() + ' resize-none font-mono leading-relaxed'} disabled={busy} />
                <p className="text-[10px] text-ink-muted mt-1">{tr("Supports **bold**, `code`, # headers, - lists, - [ ] checkboxes")}</p>
              </>
            )}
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
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Assignee")}</label>
              <input value={form.assignee} onChange={e => set('assignee', e.target.value)} placeholder={tr("John Doe")} className={inp()} disabled={busy} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Due Date")}</label>
              <input type="date" value={form.dueDate} onChange={e => set('dueDate', e.target.value)} className={inp()} disabled={busy} />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{tr("Tags (comma-separated)")}</label>
            <input value={form.tags} onChange={e => set('tags', e.target.value)} placeholder={tr("network, security, maintenance")} className={inp()} disabled={busy} />
          </div>
        </div>
        <div className="flex items-center justify-between px-6 py-4 border-t border-edge-subtle bg-navy-900/40">
          {initial && onDelete ? (
            confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-ink-muted">{tr("Delete this task?")}</span>
                <button onClick={handleDelete} disabled={deleting} className="text-[11px] text-red-400 hover:text-red-300 font-medium disabled:opacity-50">{tr("Yes")}</button>
                <button onClick={() => setConfirmDelete(false)} disabled={deleting} className="text-[11px] text-ink-muted disabled:opacity-50">{tr("No")}</button>
              </div>
            ) : (
              <button onClick={() => setConfirmDelete(true)} disabled={busy} className="flex items-center gap-1.5 text-xs text-ink-muted hover:text-red-400 transition-colors disabled:opacity-40">
                <Trash2 size={12} />  {tr("Delete")} </button>
            )
          ) : <div />}
          <div className="flex gap-2">
            <button onClick={() => !busy && onClose()} disabled={busy} className="px-4 py-1.5 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs border border-edge-default transition-colors disabled:opacity-40">{tr("Cancel")}</button>
            <button onClick={submit} disabled={busy} className="px-4 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-xs font-medium transition-all active:scale-95 disabled:opacity-60 flex items-center gap-1.5"
              style={{ boxShadow: '0 1px 10px rgba(37,99,235,0.3)' }}>
              {submitting && <Loader2 size={11} className="animate-spin" />}
              {submitting ? tr("Saving…") : initial ? tr("Save Changes") : tr("Add Task")}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function TaskCard({ task, onEdit, onDelete, onStatus, onPreview, dragBindings, dragging, pending }: {
  task: Task; onEdit: () => void; onDelete: () => Promise<void>; onStatus: (status: TaskStatus) => void; onPreview: () => void
  dragBindings: ReturnType<typeof useTaskDrag>['bindings']; dragging: boolean; pending: boolean
}) {
  const { canWrite } = useApp()
  useLocale()
  const writable = canWrite('tasks', task.id)
  const pc = PRIORITY_CONFIG[task.priority]
  const overdue = isOverdue(task.dueDate) && task.status !== 'done'
  return <article {...contextItem("tasks", task.id, task.title)} data-task-id={task.id} aria-busy={pending} className={`group rounded-xl border bg-navy-800 p-3 shadow-sm transition-colors ${dragging ? 'border-blue-500 opacity-40' : overdue ? 'border-red-500/25' : 'border-edge-subtle hover:border-edge-strong'}`}>
    <div className="flex items-start gap-2">
      {writable && <button {...dragBindings(task.id)} disabled={pending} type="button" aria-label={tr('Drag task {{name}}', { name: task.title })} title={tr('Drag to change status')} style={{ touchAction: 'none', cursor: pending ? 'not-allowed' : 'grab' }} className="-ml-1 cursor-grab rounded-md p-1 text-ink-muted hover:bg-navy-700 active:cursor-grabbing disabled:opacity-30"><GripVertical size={16} /></button>}
      <button data-context-action={tr("Open details")} onClick={onPreview} className="min-w-0 flex-1 break-words text-left text-xs font-semibold leading-relaxed text-ink-primary hover:text-blue-400"><CommentCount resource="tasks" recordId={task.id} /><RecordIndex index={task.sortIndex} />{task.title}</button>
      {writable && <button data-context-action={tr("Edit")} onClick={onEdit} disabled={pending} aria-label={tr('Edit task {{name}}', { name: task.title })} className="rounded-md p-1 text-ink-muted hover:bg-navy-700 hover:text-ink-primary disabled:opacity-30"><Edit2 size={12} /></button>}
    </div>
    {writable && !pending && <ContextDelete name={task.title} run={onDelete} />}
    {!!task.photoIds?.length && <span className="text-[11px] text-ink-link">{tr('Photos')} · {task.photoIds.length}</span>}
    {task.description.trim() && <div className="mt-2 max-h-12 overflow-hidden space-y-0.5">{renderMarkdownCompact(task.description, 2)}</div>}
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[9px] ${pc.cls}`}><span className={`h-1 w-1 rounded-full ${pc.dot}`} />{tr(pc.label)}</span>
      {task.dueDate && task.dueDate !== '0001-01-01' && <span className={`inline-flex items-center gap-1 text-[10px] ${overdue ? 'text-red-400' : 'text-ink-muted'}`}><Calendar size={10} />{task.dueDate}</span>}
      {task.assignee && <span className="inline-flex min-w-0 items-center gap-1 text-[10px] text-ink-muted"><User size={10} /><span className="max-w-28 truncate">{task.assignee}</span></span>}
    </div>
    <div className="mt-3 flex items-center justify-between gap-2 border-t border-edge-subtle pt-2">
      <span className="min-w-0 truncate text-[9px] text-ink-muted" title={task.createdByName || tr('Unknown author')}>{task.createdByName || tr('Unknown author')}</span>
      {writable ? <div className="flex items-center gap-1">{pending && <Loader2 size={12} className="animate-spin text-blue-400" />}<select disabled={pending} aria-label={tr('Status of {{name}}', { name: task.title })} value={task.status} onChange={event => onStatus(event.target.value as TaskStatus)} className="max-w-36 rounded-md border border-edge-default bg-navy-700 px-1.5 py-1 text-[10px] text-ink-secondary disabled:opacity-40">{STATUSES.map(status => <option key={status} value={status}>{tr(STATUS_CONFIG[status].label)}</option>)}</select></div> : <span className="text-[10px] text-ink-muted">{tr(STATUS_CONFIG[task.status].label)}</span>}
    </div>
  </article>
}

function TaskPreviewModal({
    task,
    project,
    onClose,
    onEdit,
}: {
    task: Task
    project?: Project
    onClose: () => void
    onEdit: () => void
}) {
  const { canWrite, assets } = useApp()
  const linked = assets.filter(asset => task.assetIds?.includes(asset.id))
  useLocale()
    const pc = PRIORITY_CONFIG[task.priority]
    const overdue = isOverdue(task.dueDate)

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />

            <div onClick={(e) => e.stopPropagation()} className="relative w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-edge-default bg-navy-800 shadow-2xl">
                <div className="flex items-start justify-between border-b border-edge-subtle px-6 py-5">

                    <div className="min-w-0 flex-1">
                        <h2 className="text-xl font-semibold text-ink-primary break-words">
                            {task.title}
                        </h2>
                        <p className="mt-2 text-xs text-ink-muted">{tr('Created by')}: {task.createdByName || tr('Unknown author')} · {new Date(task.createdAt).toLocaleString()}</p>

                        <div className="mt-3 flex flex-wrap gap-2">
                            <span className={`px-2.5 py-1 rounded-lg border text-xs font-medium ${pc.cls}`}>
                                {tr(pc.label)}
                            </span>

                            <span className="px-2.5 py-1 rounded-lg border border-edge-default bg-navy-700 text-xs text-ink-secondary">
                                {tr(STATUS_CONFIG[task.status].label)}
                            </span>

                            {project && (
                                <span className="px-2.5 py-1 rounded-lg border border-edge-default bg-navy-700 text-xs text-ink-secondary">
                                    {project.name}
                                </span>
                            )}
                        </div>
                    </div>

                    <button onClick={onClose} className="ml-4 rounded-lg p-2 text-ink-muted transition hover:bg-navy-700 hover:text-ink-primary">
                        <X size={16} />
                    </button>
                </div>

                {linked.length > 0 && (
                  <div className="flex flex-wrap gap-2 border-b border-edge-subtle px-6 py-3">
                    {linked.map(asset => <LinkedAsset key={asset.id} asset={asset} />)}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-x-10 gap-y-3 border-b border-edge-subtle px-6 py-4 text-xs">
                    {task.assignee && (
                        <div className="flex items-center gap-2 text-ink-secondary">
                            <User size={13} />
                            {task.assignee}
                        </div>
                    )}

                    {task.dueDate && task.dueDate !== '0001-01-01' && (
                        <div
                            className={`flex items-center gap-2 ${
                                overdue && task.status !== "done"
                                    ? "text-red-400"
                                    : "text-ink-secondary"
                            }`}>
                            <Calendar size={13} />
                            {task.dueDate}
                        </div>
                    )}

                    {task.tags.length > 0 && (
                        <div className="col-span-2 flex flex-wrap gap-2 pt-1">
                            {task.tags.map((tag) => (
                                <span key={tag} className="rounded-md border border-edge-subtle bg-navy-700 px-2 py-1 text-[11px] text-ink-muted">
                                    {tag}
                                </span>
                            ))}
                        </div>
                    )}
                </div>

                <div className="flex-1 overflow-y-auto px-6 py-6">
                    <TaskPhotos taskId={task.id} ids={task.photoIds}/>
                    {task.description.trim() ? (
                        <div className="space-y-1">
                            {renderMarkdown(task.description)}
                        </div>
                    ) : (
                        <div className="py-10 text-center text-sm italic text-ink-muted">
                             {tr("No description.")} </div>
                    )}
                    <Discussion resource="tasks" recordId={task.id}/>
                </div>

                <div className="flex justify-end gap-2 border-t border-edge-subtle bg-navy-900/40 px-6 py-4">
                    <button onClick={onClose} className="rounded-lg border border-edge-default bg-navy-700 px-4 py-2 text-xs text-ink-secondary transition hover:bg-navy-600">
                         {tr("Close")} </button>

                    <button hidden={!canWrite('tasks', task.id)} onClick={onEdit} className="flex items-center gap-2 rounded-lg bg-blue-500 px-4 py-2 text-xs font-medium text-white transition hover:bg-blue-400">
                        <Edit2 size={13} />
                         {tr("Edit Task")} </button>
                </div>
            </div>
        </div>
    )
}


function ProjectSwitcher({ projects, activeId, onSelect, onNew, onEdit }: {
  projects: Project[]
  activeId: string
  onSelect: (id: string) => void
  onNew: () => void
  onEdit: (p: Project) => void
}) {
  const { canWrite } = useApp()
  useLocale()
  const [open, setOpen] = useState(false)
  const active = projects.find(p => p.id === activeId)
  const label = activeId === 'all' ? tr('All Tasks') : activeId === NO_PROJECT ? tr('No Project') : active?.name ?? tr('All Tasks')
  const color = active?.color

  return (
    <div className="relative">
      <button onClick={() => setOpen(v => !v)}
        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-navy-800 border border-edge-default text-xs text-ink-secondary hover:text-ink-primary hover:border-edge-strong transition-colors">
        {color ? <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} /> : <Layers size={13} className="text-ink-muted" />}
        <span className="font-medium">{label}</span>
        <ChevronDown size={12} className={`text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full mt-1 w-64 bg-navy-750 border border-edge-default rounded-xl shadow-2xl z-40 overflow-hidden">
            <button onClick={() => { onSelect('all'); setOpen(false) }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left text-xs hover:bg-navy-700 transition-colors ${activeId === 'all' ? 'text-blue-400' : 'text-ink-secondary'}`}>
              <Layers size={13} className="flex-shrink-0" />  {tr("All Tasks")} {activeId === 'all' && <Check size={11} className="ml-auto flex-shrink-0" />}
            </button>
            <button onClick={() => { onSelect(NO_PROJECT); setOpen(false) }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left text-xs hover:bg-navy-700 transition-colors border-t border-edge-subtle ${activeId === NO_PROJECT ? 'text-blue-400' : 'text-ink-secondary'}`}>
              <span className="w-2.5 h-2.5 rounded-full border border-edge-strong flex-shrink-0" />  {tr("No Project")} {activeId === NO_PROJECT && <Check size={11} className="ml-auto flex-shrink-0" />}
            </button>
            {projects.length > 0 && <div className="border-t border-edge-subtle" />}
            {projects.map(p => (
              <div key={p.id} {...contextItem("projects", p.id, p.name)} className={`flex items-center hover:bg-navy-700 transition-colors ${activeId === p.id ? 'text-blue-400' : 'text-ink-secondary'}`}>
                <button data-context-action={tr('Select project')} onClick={() => { onSelect(p.id); setOpen(false) }} className="flex-1 flex items-center gap-2.5 px-3 py-2.5 text-left text-xs min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: p.color }} />
                  <span className="truncate"><CommentCount resource="projects" recordId={p.id} /><RecordIndex index={p.sortIndex} />{p.name}</span>
                  <span className="text-[10px] text-ink-muted flex-shrink-0">{p.taskCount}</span>
                  {activeId === p.id && <Check size={11} className="ml-auto flex-shrink-0" />}
                </button>
                <DiscussionButton resource="projects" recordId={p.id}/>
                <button data-context-action={tr("Edit")} hidden={!canWrite('projects', p.id)} onClick={() => { onEdit(p); setOpen(false) }} className="p-2 text-ink-muted hover:text-ink-primary flex-shrink-0"><Edit2 size={11} /></button>
              </div>
            ))}
            <div className="border-t border-edge-subtle">
              <button hidden={!canWrite('projects')} onClick={() => { onNew(); setOpen(false) }}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-xs text-ink-muted hover:text-ink-primary hover:bg-navy-700 transition-colors">
                <Plus size={12} />  {tr("New Project")} </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export default function Tasks() {
  const { currentOrg } = useApp()
  return currentOrg ? <TaskWorkspace key={currentOrg.id} /> : null
}

function TaskWorkspace() {
  useLocale()
  const { tasks, projects, isLoading, addTask, updateTask, updateTaskStatus, deleteTask, addProject, updateProject, deleteProject, canWrite } = useApp()
  const [modal, setModal] = useState<{ open: boolean; initial?: Task }>({ open: false })
  const [projectModal, setProjectModal] = useState<{ open: boolean; initial?: Project } | null>(null)
  const [mobileStatus, setMobileStatus] = useState<TaskStatus>('todo')
  const [activeProjectId, setActiveProjectId] = useState<string>('all')
  const { selectedId, openRecord, closeRecord, removeRecord } = useWorkspaceRecord()
  const { createOpen, openCreate, closeCreate } = useWorkspaceCreate()
  const previewTask = tasks.find(task => task.id === selectedId)
  const creating = createOpen && canWrite('tasks')
  const [query, setQuery] = useState('')
  const [pending, setPending] = useState<Set<string>>(new Set())
  const pendingRef = useRef(new Set<string>())
  const [announcement, setAnnouncement] = useState('')
  const changeStatus = async (id: string, status: TaskStatus) => {
    const task = tasks.find(task => task.id === id)
    if (!task || task.status === status || !canWrite('tasks', id) || pendingRef.current.has(id)) return
    pendingRef.current.add(id); setPending(new Set(pendingRef.current))
    try { await updateTaskStatus(id, status); setAnnouncement(tr('Task {{name}} moved to {{status}}', { name: task.title, status: tr(STATUS_CONFIG[status].label) })) }
    catch { setAnnouncement(tr('Task status could not be saved')) }
    finally { pendingRef.current.delete(id); setPending(new Set(pendingRef.current)) }
  }
  const { drag, bindings } = useTaskDrag((id, status) => { void changeStatus(id, status) })


  const filteredTasks = tasks.filter(t => `${t.title} ${t.description} ${t.assignee} ${t.tags.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())).filter(t => {
    if (activeProjectId === 'all') return true
    if (activeProjectId === NO_PROJECT) return !t.projectId
    return t.projectId === activeProjectId
  })

  const byStatus = (s: TaskStatus) => filteredTasks.filter(t => t.status === s)

  const handleSaveTask = async (data: Omit<Task, 'id' | 'createdAt'>) => {
    if (modal.initial) {
      await updateTask({ ...modal.initial, ...data })
    } else {
      await addTask(data)
    }
    if (creating) closeCreate()
    else setModal({ open: false })
  }

  const handleDeleteTask = async (id: string) => {
    await deleteTask(id)
    setModal({ open: false })
    removeRecord(id)
  }

  const handleSaveProject = async (data: Omit<Project, 'id' | 'createdAt' | 'taskCount'>) => {
    if (projectModal?.initial) {
      await updateProject({ ...projectModal.initial, ...data })
    } else {
      const created = await addProject(data)
      setActiveProjectId(created.id) // jump straight into the new project
    }
  }

  const handleDeleteProject = async (id: string) => {
    await deleteProject(id)
    if (activeProjectId === id) setActiveProjectId('all')
    setProjectModal(null)
  }

  const colHeader = (s: TaskStatus) => {
    const count = byStatus(s).length
    const colCls: Record<TaskStatus, string> = {
      'todo': 'text-ink-secondary',
      'in-progress': 'text-cyan-400',
      'done': 'text-green-400',
    }
    return (
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <p className={`text-xs font-semibold ${colCls[s]}`}>{tr(STATUS_CONFIG[s].label)}</p>
          <span className="text-[10px] font-mono text-ink-muted bg-navy-700 border border-edge-subtle px-1.5 py-0.5 rounded-full">{count}</span>
        </div>
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className="p-6 flex items-center justify-center h-64">
        <Loader2 size={20} className="animate-spin text-ink-muted" />
      </div>
    )
  }

  const defaultProjectId = activeProjectId !== 'all' && activeProjectId !== NO_PROJECT ? activeProjectId : undefined

  return (
    <div className="workspace-panel task-workspace flex-col">
      {/* Header */}
      <div className="flex items-start justify-between mb-4 gap-4 flex-wrap">
        <div>
          <h1 className="workspace-title text-ink-primary flex items-center gap-2"><FolderKanban size={18} className="text-blue-400" />  {tr("Tasks")}</h1>
          <p className="text-xs text-ink-muted mt-0.5">{filteredTasks.length}  {tr("tasks ·")} {byStatus('in-progress').length}  {tr("in progress")}</p>
        </div>
        <button hidden={!canWrite('tasks')} onClick={openCreate}
          className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-500 hover:bg-blue-400 active:scale-95 text-white text-sm font-medium transition-all flex-shrink-0"
          style={{ boxShadow: '0 1px 12px rgba(37,99,235,0.3)' }}>
          <Plus size={14} />  {tr("Add Task")} </button>
      </div>

      {/* Project switcher */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <ProjectSwitcher
          projects={projects}
          activeId={activeProjectId}
          onSelect={setActiveProjectId}
          onNew={() => setProjectModal({ open: true })}
          onEdit={p => setProjectModal({ open: true, initial: p })}
        />
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-edge-default bg-navy-800 px-3 py-2 text-ink-muted"><Search size={14} /><input type="search" style={{ minHeight: 0 }} aria-label={tr('Search tasks')} placeholder={tr('Search tasks')} maxLength={200} value={query} onChange={event => setQuery(event.target.value)} className="w-full bg-transparent text-xs text-ink-primary outline-none" /></label>
      </div>
      <p className="mb-3 text-[11px] text-ink-muted">{tr('Drag cards by the handle to change status, or use the status menu. Saved indices determine the order within columns.')}</p>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>

      {/* Mobile status tabs */}
      <div className="mb-4 flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl border border-edge-subtle bg-navy-800 p-1 lg:hidden">
        {STATUSES.map(s => (
          <button key={s} data-task-status={s} onClick={() => setMobileStatus(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${drag?.target === s ? 'ring-2 ring-blue-400' : ''} ${mobileStatus === s ? 'bg-navy-600 text-ink-primary' : 'text-ink-muted hover:text-ink-secondary'}`}>
            {tr(STATUS_CONFIG[s].label)}
            <span className="ml-1.5 text-[10px] text-ink-muted">{byStatus(s).length}</span>
          </button>
        ))}
      </div>

      <div data-task-board className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-3">
        {STATUSES.map(status => <section key={status} data-task-status={status} aria-label={tr(STATUS_CONFIG[status].label)} className={`min-h-0 flex-col overflow-hidden rounded-2xl border bg-navy-900/30 ${mobileStatus === status ? 'flex' : 'hidden lg:flex'} ${drag?.target === status ? 'border-blue-400 bg-blue-500/5 ring-1 ring-blue-400/40' : STATUS_CONFIG[status].col}`}>
          <div className="shrink-0 border-b border-edge-subtle px-4 pt-4">{colHeader(status)}</div>
          <div data-task-scroll tabIndex={0} aria-label={tr('Tasks: {{status}}', { status: tr(STATUS_CONFIG[status].label) })} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3 focus-visible:outline-2 focus-visible:outline-blue-400">
            {byStatus(status).length === 0 ? <div className="flex h-full min-h-32 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-edge-subtle"><CheckSquare size={22} className="text-ink-muted opacity-40" /><p className="text-xs text-ink-muted">{tr('No tasks')}</p>{drag && <p className="text-xs text-blue-400">{tr('Drop task here')}</p>}</div> : byStatus(status).map(task =>
              <TaskCard key={task.id} task={task} onDelete={() => handleDeleteTask(task.id)} onEdit={() => setModal({ open: true, initial: task })} onPreview={() => openRecord(task.id)} onStatus={next => { void changeStatus(task.id, next) }} dragBindings={bindings} dragging={drag?.id === task.id} pending={pending.has(task.id)} />)}
          </div>
        </section>)}
      </div>
      {drag && <div aria-hidden="true" className="pointer-events-none fixed z-[90] max-w-64 rounded-xl border border-blue-400 bg-navy-800 px-4 py-3 text-xs font-medium text-ink-primary shadow-2xl" style={{ left: Math.max(8, Math.min(drag.x + 14, window.innerWidth - 264)), top: Math.max(8, Math.min(drag.y + 14, window.innerHeight - 80)) }}>{tasks.find(task => task.id === drag.id)?.title}<p className="mt-1 text-[10px] text-blue-400">{drag.target ? tr(STATUS_CONFIG[drag.target].label) : tr('Choose a column')}</p></div>}

      {(modal.open || creating) && (
        <TaskModal
          initial={modal.initial}
          projects={projects}
          defaultProjectId={defaultProjectId}
          onClose={creating ? closeCreate : () => setModal({ open: false })}
          onSave={handleSaveTask}
          onDelete={modal.initial ? () => handleDeleteTask(modal.initial!.id) : undefined}
        />
      )}

      {projectModal?.open && (
        <ProjectModal
          initial={projectModal.initial}
          onClose={() => setProjectModal(null)}
          onSave={handleSaveProject}
          onDelete={projectModal.initial ? () => handleDeleteProject(projectModal.initial!.id) : undefined}
        />
      )}

      {previewTask && !creating && !modal.open && (
        <TaskPreviewModal
            task={previewTask}
            project={projects.find(p => p.id === previewTask.projectId)}
            onClose={closeRecord}
            onEdit={() => {
              removeRecord(previewTask.id)
              setModal({
                open: true,
                initial: previewTask
              })
            }}
        />
      )}
    </div>
  )
}
