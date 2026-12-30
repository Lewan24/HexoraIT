import { MentionField, Discussion } from './Discussion'
import { DevicePorts } from './DevicePorts'
import LabelButton from './LabelButton'
import AssetStatusBadge from './AssetStatusBadge'
import AssetHistory from './AssetHistory'
import AssetIcon from './AssetIcon'
import TaskPhotos from './TaskPhotos'
import type { Asset, PhotoChange } from '../api/types'
import { assetsApi } from '../api/resources'
import RackLayout from './RackLayout'
import AssetRelations from './AssetRelations'
import { AssetFiles } from './FileAssetLinks'
import { ArticleDialog } from './KnowledgeBase'
import { contextItem } from './ui/contextItems'
import { TaskModal } from './Tasks'
import { IncidentModal } from './IncidentLog'
import AssetForm from './AssetForm'
import Operations from './Operations'
import { tr, useLocale } from '../i18n'
import { useState } from 'react'
import { Paperclip, ArrowLeft, Edit2, Star, ArrowUpRight, Server, MapPin, User, Clock, Network, Tag, FileText, Link2, Trash2, X, Loader2 } from 'lucide-react'
import { money } from '../lib/inventoryMoney'
import { useApp } from '../context/useApp'
import type { NavigateWorkspace } from '../App'
import { updateWorkspaceParams, useWorkspaceParam } from '../lib/workspaceHistory'

interface Props { assetId: string | null; navigate: NavigateWorkspace }
type Tab = 'rack' | 'overview' | 'history' | 'relations' | 'related' | 'documentation' | 'files' | 'changes'

function AssetPhotos({ asset }: { asset: Asset }) {
  const { canWrite, reloadAssets } = useApp()
  const [changes, setChanges] = useState<PhotoChange[]>([])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const writable = canWrite('assets', asset.id)
  if (!writable && !asset.photoIds?.length) return null

  async function save() {
    setBusy(true)
    setFailed(false)
    try {
      await assetsApi.photos(asset.id, changes)
      setChanges([])
      await reloadAssets()
    } catch { setFailed(true) }
    finally { setBusy(false) }
  }

  return <section className="space-y-3 rounded-xl border border-edge-default bg-navy-800 p-4">
    <TaskPhotos resource="assets" taskId={asset.id} ids={asset.photoIds} changes={changes}
      onChange={writable ? setChanges : undefined} onBusy={setBusy} disabled={busy}/>
    {failed && <p role="alert" className="text-xs text-red-400">{tr('Photo update failed')}</p>}
    {writable && changes.length > 0 && <div className="flex justify-end gap-3 text-xs">
      <button disabled={busy} onClick={() => { setChanges([]); setFailed(false) }}>{tr('Cancel')}</button>
      <button className="rounded-lg bg-blue-600 px-4 py-2 text-white disabled:opacity-50" disabled={busy} onClick={save}>{tr('Save')}</button>
    </div>}
  </section>
}

export default function AssetDetails({ assetId, navigate }: Props) {
  useLocale()
  const { currentOrg, assets, inventory = [], isLoading, updateAsset, deleteAsset, toggleStarAsset, canWrite, canRead,
    knowledgeArticles, addKnowledge, plans, warrantyItems, incidents, addIncident, tasks, addTask, projects, failedResources } = useApp()
  const [creating, setCreating] = useState<'tasks' | 'incidents' | 'knowledge' | null>(null)
  const asset = assets.find(a => a.id === assetId)
  const [editing, setEditing] = useState(false)
  const [section] = useWorkspaceParam('section')
  const modules = ['plans', 'warranty', 'incidents', 'tasks'].filter(key => canRead(key))
  const showRelated = modules.length > 0
  const showFiles = canRead('files')
  const showDocumentation = canRead('knowledge')
  const showChanges = canRead('operations')
  const tab: Tab = section === 'related' && showRelated ? 'related'
    : section === 'rack' && asset?.type === 'Rack' ? 'rack'
    : section === 'history' ? 'history'
    : section === 'relations' ? 'relations'
    : section === 'files' && showFiles ? 'files'
    : section === 'documentation' && showDocumentation ? 'documentation'
    : section === 'changes' && showChanges ? 'changes' : 'overview'
  const [editNotes, setEditNotes] = useState(false)
  const [notes, setNotes] = useState('')
  const [savingNotes, setSavingNotes] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 size={20} className="animate-spin text-ink-muted" />
      </div>
    )
  }

  if (!asset) return (
    <div className="flex flex-col items-center justify-center h-full gap-3">
      <p role="status" className="text-ink-muted text-sm">{failedResources.includes('assets') ? tr("Failed to load organization data") : tr("Asset not found")}</p>
      <button onClick={() => navigate('assets')} className="text-xs text-blue-400 hover:text-blue-300 transition-colors">{tr("← Back to Assets")}</button>
    </div>
  )
  const entry = inventory.find(e => e.assetIds.includes(asset.id))

  const saveNotes = async () => {
    setSavingNotes(true)
    try {
      await updateAsset({ ...asset, notes })
      setEditNotes(false)
    } finally {
      setSavingNotes(false)
    }
  }
  const handleDelete = async () => {
    setDeleting(true)
    try {
      await deleteAsset(asset.id)
      navigate('assets')
    } catch {
      setDeleting(false)
    }
  }
  const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <Server size={13} /> },
    ...(asset.type === 'Rack' ? [{ id: 'rack' as const, label: 'Rack layout', icon: <Server size={13} /> }] : []),
    { id: 'relations', label: 'Dependencies', icon: <Network size={13} /> },
    ...(showRelated ? [{ id: 'related' as const, label: 'Related Items', icon: <Link2 size={13} /> }] : []),
    ...(showDocumentation ? [{ id: 'documentation' as const, label: 'Documentation', icon: <FileText size={13} /> }] : []),
    ...(showFiles ? [{ id: 'files' as const, label: 'Files', icon: <Paperclip size={13} /> }] : []),
    { id: 'history', label: 'History', icon: <Clock size={13} /> },
    ...(showChanges ? [{ id: 'changes' as const, label: 'Related Changes', icon: <FileText size={13} /> }] : []),
  ]

  const related = [
    ...tasks.filter(t => t.assetIds?.includes(asset.id) && canRead('tasks', t.id))
      .map(t => ({ view: 'tasks' as const, id: t.id, label: tr('Tasks'), title: t.title })),
    ...incidents.filter(i => i.assetIds?.includes(asset.id) && canRead('incidents', i.id))
      .map(i => ({ view: 'incidents' as const, id: i.id, label: tr('Incidents'), title: i.title })),
    ...plans.filter(p => p.assetIds.includes(asset.id) && canRead('plans', p.id))
      .map(p => ({ view: 'plans' as const, id: p.id, label: tr('Plans'), title: p.title })),
    ...warrantyItems.filter(w => w.assetId === asset.id && canRead('warranty', w.id))
      .map(w => ({ view: 'warranty' as const, id: w.id, label: tr('Warranty'), title: w.name })),
  ]
  const documentation = tab === 'documentation'
  const items = documentation ? knowledgeArticles
    .filter(a => a.assetIds?.includes(asset.id) && canRead('knowledge', a.id))
    .map(a => ({ view: 'knowledge' as const, id: a.id, label: a.category || tr('Knowledge Base'), title: a.title }))
    : related
  const incomplete = documentation ? failedResources.includes('knowledge') : failedResources.some(key => modules.includes(key))

  return (
    <div>
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-ink-muted mb-5 font-mono">
        <button onClick={() => navigate('assets')} className="flex items-center gap-1 hover:text-ink-primary transition-colors">
          <ArrowLeft size={12} />  {tr("Assets")} </button>
        <span>/</span>
        <span className="text-ink-secondary">{asset.name}</span>
      </div>
      {/* Header */}
      <div {...contextItem("assets", asset.id, asset.name)} className="flex flex-wrap gap-3 items-start justify-between mb-6">
        <div className="flex min-w-0 [overflow-wrap:anywhere] items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-navy-700 border border-edge-default flex items-center justify-center flex-shrink-0">
            <AssetIcon type={asset.type} size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="workspace-title font-mono text-ink-primary">{asset.name}</h1>
              <AssetStatusBadge status={asset.status} />
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono border bg-blue-500/15 text-blue-300 border-blue-500/30">{tr(asset.type)}</span>
            </div>
            <p className="text-xs text-ink-muted mt-1 font-mono">{asset.ip} · {asset.location}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <LabelButton devices={[asset]} compact />
          <button aria-label={tr(asset.starred ? "Unstar" : "Star")} data-context-action={tr(asset.starred ? "Unstar" : "Star")} disabled={!canWrite("assets", asset.id)} onClick={() => toggleStarAsset(asset.id)}
            className={`p-2 rounded-lg border transition-all ${asset.starred ? 'bg-yellow-500/10 border-yellow-500/30 text-yellow-400' : 'bg-navy-800 border-edge-default text-ink-muted hover:text-yellow-400 hover:border-yellow-500/30'}`}>
            <Star size={15} fill={asset.starred ? 'currentColor' : 'none'} />
          </button>
          <button data-context-action={tr("Edit")} disabled={!canWrite('assets', asset.id)} onClick={() => setEditing(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-navy-800 border border-edge-default text-ink-secondary text-xs hover:border-edge-strong transition-colors">
            <Edit2 size={13} />  {tr("Edit")} </button>
          {canWrite('assets', asset.id) && (
            <button aria-label={tr("Delete asset")} data-context-action={tr("Delete asset")} onClick={() => setConfirmDelete(true)}
              className="p-2 rounded-lg border border-edge-default text-red-400 hover:bg-red-500/10">
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>
      {/* Tabs */}
      <div className="flex overflow-x-auto border-b border-edge-subtle mb-6">
        {TABS.map(t => (
          <button aria-pressed={tab === t.id} key={t.id} onClick={() => updateWorkspaceParams({
            section: t.id === 'overview' ? null : t.id, operation: null, operationTab: null,
          })}
            className={`flex shrink-0 items-center gap-1.5 px-4 py-2.5 text-xs border-b-2 transition-all -mb-px ${tab === t.id ? 'border-blue-500 text-blue-400' : 'border-transparent text-ink-muted hover:text-ink-secondary'}`}>
            {t.icon} {tr(t.label)}
          </button>
        ))}
      </div>
      {tab === 'history' && <AssetHistory key={asset.id} assetId={asset.id} />}
      {tab === 'rack' && <RackLayout key={asset.id} rack={asset} navigate={navigate} />}
      {tab === 'relations' && <AssetRelations key={asset.id} asset={asset} navigate={navigate} />}
      {tab === 'files' && currentOrg && <AssetFiles key={currentOrg.id + asset.id} orgId={currentOrg.id} assetId={asset.id} />}
      {tab === 'changes' && <Operations assetId={asset.id} />}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="min-w-0 lg:col-span-2 space-y-4">
            <DevicePorts key={asset.id} device={asset} navigate={navigate}/>
            {/* General info */}
            <InfoCard title={tr("General Information")} icon={<Server size={14} className="text-blue-400" />}>
              <InfoRow icon={<MapPin size={12} />} label={tr("Location")} value={asset.location || tr("No location")} />
              <InfoRow icon={<User size={12} />} label={tr("Owner")} value={asset.owner} />
              <InfoRow icon={<User size={12} />} label={tr('Technical owner')} value={asset.technicalOwner || '—'} />
              <InfoRow icon={<Tag size={12} />} label={tr('Criticality')} value={tr('criticality-' + (asset.criticality ?? 'Unspecified'))} />
              {entry && <button className="block max-w-full py-2 text-left text-xs text-ink-link wrap-anywhere hover:underline"
                onClick={() => navigate('inventory', entry.id)}>{tr('Inventory number')} · {entry.number} →</button>}
              {entry && <InfoRow icon={<Tag size={12} />} label={tr('Unit value')} value={money(entry.unitValue)} mono />}
              {asset.serial && <InfoRow icon={<Tag size={12} />} label={tr("Serial")} value={asset.serial} mono />}
              <InfoRow icon={<Clock size={12} />} label={tr("Last Updated")} value={asset.updatedAt} />
            </InfoCard>
            {!!asset.specifications?.length && <InfoCard title={tr('Specifications')} icon={<Server size={14} className="text-ink-link" />}>
              {asset.specifications.map(s => <div key={s.label} className="grid grid-cols-2 gap-3 py-2 text-xs wrap-anywhere">
                <span className="text-ink-muted">{s.label}</span><span className="text-ink-primary">{s.value}</span>
              </div>)}
            </InfoCard>}
            {/* Technical details */}
            <InfoCard title={tr("Network")} icon={<Network size={14} className="text-cyan-400" />}>
              <InfoRow icon={<Network size={12} />} label={tr("IP Address")} value={asset.ip} mono />
              <InfoRow icon={<Network size={12} />} label={tr("Type")} value={tr(asset.type)} />
              <InfoRow icon={<Server size={12} />} label={tr("Status")} value={tr('asset-status-' + asset.status)} />
            </InfoCard>
            {/* Notes — editable */}
            <div className="bg-navy-800 border border-edge-subtle rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold text-ink-primary flex items-center gap-2">
                  <FileText size={13} className="text-green-400" />  {tr("Notes")} </h3>
                {!editNotes ? (
                  <button disabled={!canWrite("assets", asset.id)} onClick={() => { setNotes(asset.notes); setEditNotes(true) }} className="text-[10px] text-ink-link hover:text-blue-300 transition-colors flex items-center gap-1">
                    <Edit2 size={10} />  {tr("Edit")} </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => setEditNotes(false)} disabled={savingNotes} className="text-[10px] text-ink-muted hover:text-ink-primary transition-colors flex items-center gap-1 disabled:opacity-40"><X size={10} />  {tr("Cancel")}</button>
                    <button onClick={saveNotes} disabled={savingNotes} className="text-[10px] text-green-400 hover:text-green-300 transition-colors font-medium flex items-center gap-1 disabled:opacity-60">
                      {savingNotes && <Loader2 size={10} className="animate-spin" />}
                      {savingNotes ? tr("Saving…") : tr("Save")}
                    </button>
                  </div>
                )}
              </div>
              {editNotes ? (
                <MentionField resource="assets" recordId={asset.id} value={notes} onChange={e => setNotes(e.target.value)} rows={4} disabled={savingNotes}
                  className="w-full px-3 py-2.5 rounded-lg bg-navy-700 border border-edge-default text-ink-secondary text-xs leading-relaxed focus:border-blue-500 focus:outline-none resize-none transition-colors disabled:opacity-60" />
              ) : (
                <p className="text-xs text-ink-secondary leading-relaxed">
                  {asset.notes || <span className="text-ink-muted italic">{tr("No notes yet. Click Edit to add some.")}</span>}
                </p>
              )}
            </div>
            <AssetPhotos key={asset.id} asset={asset} />
            <Discussion resource="assets" recordId={asset.id}/>
          </div>
          {/* Right sidebar */}
          <div className="space-y-4">
            {currentOrg && canRead('files') && <AssetFiles key={currentOrg.id + asset.id} orgId={currentOrg.id} assetId={asset.id} photosOnly />}
            <InfoCard title={tr("Status")} icon={<Server size={14} className="text-green-400" />}>
              <div className="space-y-3">
                {[
                  { label: 'Status', value: tr('asset-status-' + asset.status), ok: asset.status === 'online' },
                  { label: 'Last Updated', value: asset.updatedAt, ok: true },
                ].map((s, i) => (
                  <div key={i} className="flex justify-between items-center">
                    <span className="text-xs text-ink-muted">{tr(s.label)}</span>
                    <span className={`text-xs font-mono capitalize ${s.ok && s.label === 'Status' ? 'text-green-400' : s.label === 'Status' ? 'text-red-400' : 'text-ink-secondary'}`}>{s.value}</span>
                  </div>
                ))}
              </div>
            </InfoCard>
            <InfoCard title={tr("Tags")} icon={<Tag size={14} className="text-purple-500" />}>
              {asset.tags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {asset.tags.map(tag => (
                    <span key={tag} className="px-2 py-0.5 rounded-md bg-navy-700 text-[11px] text-ink-secondary font-mono border border-edge-subtle">{tag}</span>
                  ))}
                </div>
              ) : <p className="text-xs text-ink-muted">{tr("No tags")}</p>}
            </InfoCard>
          </div>
        </div>
      )}
      {(tab === 'related' || documentation) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="col-span-full flex flex-wrap gap-2 empty:hidden">
            {(documentation ? ['knowledge'] as const : ['tasks', 'incidents'] as const).map(key => canWrite(key) && (
              <button key={key} type="button" onClick={() => setCreating(key)}
                className="min-h-11 rounded-lg border border-blue-500/40 bg-blue-500/10 px-4 text-sm font-medium text-ink-link hover:bg-blue-500/20">
                + {tr(key === 'knowledge' ? 'New Article' : key === 'tasks' ? 'Add Task' : 'Log Incident')}
              </button>
            ))}
          </div>
          {incomplete && <p role="alert" className="col-span-full text-sm text-amber-400">{tr("Failed to load organization data")}</p>}
          {!incomplete && !items.length && <p role="status" className="col-span-full text-sm text-ink-secondary">{tr("No records found.")}</p>}
          {items.map(item => (
            <button key={item.view + item.id} onClick={() => navigate(item.view, item.id)}
              className="group min-w-0 rounded-xl border border-edge-default bg-navy-800 p-4 text-left transition-colors hover:border-blue-500/60 hover:bg-navy-700 focus-visible:outline-blue-400">
              <span className="flex items-center justify-between wrap-anywhere text-xs text-ink-secondary">
                {item.label}<ArrowUpRight size={16} className="text-ink-link" />
              </span>
              <span className="mt-2 block text-sm font-medium text-ink-primary [overflow-wrap:anywhere] group-hover:text-ink-link">{item.title}</span>
            </button>
          ))}
        </div>
      )}
      {creating === 'knowledge' && documentation && canWrite('knowledge') && (
        <ArticleDialog initialAssetId={asset.id} startEditing writable close={() => setCreating(null)}
          save={async data => { await addKnowledge(data); setCreating(null) }} />
      )}
      {creating === 'incidents' && tab === 'related' && canWrite('incidents') && (
        <IncidentModal assetId={asset.id} onClose={() => setCreating(null)}
          onSave={async data => { await addIncident(data); setCreating(null) }} />
      )}
      {creating === 'tasks' && tab === 'related' && canWrite('tasks') && (
        <TaskModal assetId={asset.id} projects={projects} onClose={() => setCreating(null)}
          onSave={async data => { await addTask(data); setCreating(null) }} />
      )}
      {editing && canWrite('assets', asset.id) && <AssetForm
        key={asset.id}
        initial={asset}
        onClose={() => setEditing(false)}
        onSave={async data => {
          await updateAsset({ ...asset, ...data })
          setEditing(false)
          setEditNotes(false)
        }}
      />}
      {/* Delete confirm */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => !deleting && setConfirmDelete(false)}>
          <div className="relative bg-navy-800 border border-red-500/30 rounded-2xl shadow-2xl w-full max-w-sm p-6" style={{ animation: 'modalIn 0.15s ease-out' }} onClick={e => e.stopPropagation()}>
            <style>{"@keyframes modalIn { from { opacity:0; transform:scale(0.95) translateY(4px); } to { opacity:1; transform:scale(1) translateY(0); } }"}</style>
            <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto mb-4"><Trash2 size={18} className="text-red-400" /></div>
            <h3 className="text-sm font-semibold text-ink-primary text-center mb-1">{tr("Delete Asset")}</h3>
            <p className="text-xs text-ink-muted text-center mb-5">{tr("Delete")} <span className="text-ink-primary font-mono">{asset.name}</span>{tr("? This cannot be undone.")}</p>
            {(!!asset.ports?.length || !!asset.panels?.length) && <p className="mb-3 text-sm text-amber-400">{tr('Port deletion warning')}</p>}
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
function InfoCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  useLocale()
  return (
    <div className="bg-navy-800 border border-edge-subtle rounded-xl p-5">
      <h3 className="text-xs font-semibold text-ink-primary mb-4 flex items-center gap-2">{icon} {title}</h3>
      {children}
    </div>
  )
}
function InfoRow({ icon, label, value, mono }: { icon: React.ReactNode; label: string; value: string; mono?: boolean }) {
  useLocale()
  return (
    <div className="flex items-start gap-2 py-1.5 border-b border-edge-subtle last:border-0">
      <span className="text-ink-muted mt-0.5 flex-shrink-0">{icon}</span>
      <span className="text-xs text-ink-muted w-24 flex-shrink-0">{label}</span>
      <span className={`text-xs text-ink-secondary ${mono ? 'font-mono' : ''}`}>{value}</span>
    </div>
  )
}
