import { CommentCount } from './Discussion'
import { FileAssetsDialog } from './FileAssetLinks'
import { downloadStoredFile } from '../lib/downloadStoredFile'
import { contextItem } from './ui/contextItems'
import ContextCommand from './ui/ContextCommand'
import RecordIndex from './RecordIndex'
import { tr, useLocale } from '../i18n'
import { useState, useEffect, useCallback, useRef } from 'react'
import {
  Folder, FolderPlus, Upload, MoreVertical, Trash2, Download, Eye,
  ChevronRight, Loader2, FileText, Image as ImageIcon, FileSpreadsheet,
  FileCode, File as FileIcon, X, FolderInput, Check,
  Edit2, Network, ExternalLink, Link2
} from 'lucide-react'
import { useApp } from '../context/useApp'
import { filesApi } from '../api/resources'
import { getPreviewKind, formatFileSize } from '../lib/filePreview'
import FilePreviewModal from './FilePreviewModal'
import type { FileFolder, StoredFile } from '../api/types'
import { ApiError } from '../api/http'
import { closeWorkspacePanel, openWorkspacePanel, updateWorkspaceParams, useWorkspaceParam } from '../lib/workspaceHistory'

function iconFor(file: StoredFile) {
  const kind = getPreviewKind(file.name, file.mimeType)
  if (kind === 'pdf') return <FileText size={18} className="text-red-400" />
  if (kind === 'image') return <ImageIcon size={18} className="text-blue-400" />
  if (kind === 'xlsx') return <FileSpreadsheet size={18} className="text-green-400" />
  if (kind === 'docx') return <FileText size={18} className="text-blue-400" />
  if (kind === 'text') return <FileCode size={18} className="text-cyan-400" />
  return <FileIcon size={18} className="text-ink-muted" />
}

interface Crumb { id?: string; name: string }
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024 * 1024
const MAX_NETWORK_PROJECT_BYTES = 10 * 1024 * 1024
const MAX_FILES_PER_BATCH = 20

export default function FileExplorer({ networkProjects = false }: { networkProjects?: boolean }) {
  const { currentOrg } = useApp()
  return <FileExplorerContent key={`${currentOrg?.id ?? 'none'}:${networkProjects}`} networkProjects={networkProjects} />
}

function FileExplorerContent({ networkProjects }: { networkProjects: boolean }) {
  useLocale()
  const { currentOrg, toast, canWrite, canRead } = useApp()
  const [pathParam] = useWorkspaceParam('path')
  const [linksId, setLinksId] = useState<string>()
  const [previewId] = useWorkspaceParam('file')
  const folderPath = networkProjects ? '' : pathParam ?? ''
  const ancestorIds = folderPath ? folderPath.split('/').filter(Boolean) : []
  const currentFolderId = ancestorIds.at(-1)
  const [folderHistory, setFolderHistory] = useState<{ path: string; crumbs: Crumb[] }>({ path: '', crumbs: [] })
  const [folders, setFolders] = useState<FileFolder[]>([])
  const [files, setFiles] = useState<StoredFile[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [failedProjects, setFailedProjects] = useState<{ name: string; message: string }[]>([])
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'file' | 'folder'; id: string; name: string } | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const replacementInputRef = useRef<HTMLInputElement>(null)
  const replacementTarget = useRef<StoredFile | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [renameTarget, setRenameTarget] = useState<{ type: 'file' | 'folder'; id: string; name: string } | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [moveTarget, setMoveTarget] = useState<{ type: 'file' | 'folder'; id: string; name: string; currentFolderId?: string } | null>(null)

  const request = useRef(0)
  const invalidateRequest = useCallback(() => { request.current++ }, [])
  const linkTarget = files.find(file => file.id === linksId)
  const previewFile = files.find(file => file.id === previewId)
  const breadcrumbs = [{ id: undefined, name: 'Files' }, ...(folderHistory.path === folderPath ? folderHistory.crumbs : [])]
  const canCreate = canWrite('files')

  const load = useCallback(async () => {
    if (!currentOrg) return
    if (!networkProjects && (new URL(window.location.href).searchParams.get('path') ?? '') !== folderPath) return
    const version = ++request.current
    setLoading(true)
    setLoadFailed(false)
    try {
      const trail = folderPath ? folderPath.split('/').filter(Boolean) : []
      if (trail.length > 100) {
        setLoadFailed(true)
        return
      }
      const requestedFolderId = trail.at(-1)
      const [f, fl, ancestors] = await Promise.all([
        networkProjects ? Promise.resolve([]) : filesApi.getFolders(currentOrg.id, requestedFolderId),
        filesApi.getFiles(currentOrg.id, requestedFolderId, networkProjects),
        Promise.all(trail.map((_, index) => filesApi.getFolders(currentOrg.id, trail[index - 1]))),
      ])
      if (request.current !== version) return
      const crumbs = trail.flatMap((id, index) => {
        const folder = ancestors[index]?.find(item => item.id === id)
        return folder ? [{ id, name: folder.name }] : []
      })
      if (crumbs.length !== trail.length) {
        setFolders([])
        setFiles([])
        setLoadFailed(true)
        return
      }
      setFolderHistory({ path: folderPath, crumbs })
      setFolders(f)
      setFiles(fl)
    } catch {
      if (request.current !== version) return
      setLoadFailed(true)
      if (!networkProjects) toast(tr("Failed to load files"), 'error')
    } finally {
      if (request.current === version) setLoading(false)
    }
  }, [currentOrg, folderPath, networkProjects, toast, setFiles, setFolders, setFolderHistory, setLoadFailed, setLoading])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); return invalidateRequest }, [load, invalidateRequest])
  useEffect(() => {
    const refresh = (event: Event) => { const detail = (event as CustomEvent).detail; if (detail?.organizationId === currentOrg?.id && ['files', 'folders'].includes(detail.resource)) void load() }
    window.addEventListener('organization-record-order-changed', refresh)
    return () => window.removeEventListener('organization-record-order-changed', refresh)
  }, [load, currentOrg?.id])

  const openFolder = (folder: FileFolder) => {
    if (folderHistory.path === folderPath && !ancestorIds.includes(folder.id))
      updateWorkspaceParams({ path: [...ancestorIds, folder.id].join('/'), file: null })
  }
  const jumpTo = (index: number) => updateWorkspaceParams({ path: ancestorIds.slice(0, index).join('/'), file: null })
  const openPreview = (file: StoredFile) => openWorkspacePanel('file', file.id)

  const handleUpload = async (fileList: FileList | File[]) => {
    if (uploading || !currentOrg || !canCreate)
        return

    if (previewFile)
        return

    const filesArr = Array.from(fileList)
    if (filesArr.length === 0)
        return
    if (filesArr.length > MAX_FILES_PER_BATCH) {
      toast(tr("Select at most {{value1}} files at once.", { value1: MAX_FILES_PER_BATCH }), 'error')
      return
    }
    if (!networkProjects && filesArr.some(file => file.size > MAX_UPLOAD_BYTES)) {
      toast(tr("Each file must be at most 8 GiB."), 'error')
      return
    }

    setUploading(true)
    setFailedProjects([])

    let failed = 0
    const rejected: typeof failedProjects = []
    for (const f of filesArr) {
      try {
        if (networkProjects && f.size > MAX_NETWORK_PROJECT_BYTES)
          throw new Error(tr('Network projects must be at most 10 MiB.'))
        await filesApi.upload(currentOrg.id, f, currentFolderId, networkProjects)
      } catch (error) {
        failed++
        if (networkProjects)
          rejected.push({ name: f.name, message: error instanceof Error ? tr(error.message) : tr('Failed to upload project.') })
      }
    }
    setFailedProjects(rejected)
    if (failed > 0)
        toast(tr("{{value1}} file(s) failed to upload", { value1: failed }), 'error')
    else
        toast(filesArr.length === 1 ? tr("File uploaded") : tr("{{value1}} files uploaded", { value1: filesArr.length }))

    await load()
    setUploading(false)
  }

  const handleReplace = async (file: File) => {
    const target = replacementTarget.current
    replacementTarget.current = null
    if (!target || uploading || !canWrite('files', target.id)) return
    if (file.size === 0 || file.size > (networkProjects ? MAX_NETWORK_PROJECT_BYTES : MAX_UPLOAD_BYTES)) {
      toast(tr(networkProjects ? 'Choose a non-empty JSON file up to 10 MiB.' : 'Choose a non-empty file up to 8 GiB.'), 'error')
      return
    }
    if (networkProjects && !window.confirm(tr('Replace the contents of “{{oldName}}” with the selected JSON?', { oldName: target.name }))) return
    if (!networkProjects && file.name !== target.name && !window.confirm(tr('Replace “{{oldName}}” with “{{newName}}”? The previous content will be lost.', { oldName: target.name, newName: file.name }))) return
    setUploading(true)
    try {
      await filesApi.replace(target.id, file)
      toast(tr('File updated'))
      await load()
    } catch (error) {
      toast(error instanceof ApiError ? tr(error.message) : tr('Failed to update file'), 'error')
    } finally { setUploading(false) }
  }

  const handleCreateFolder = async () => {
    if (!currentOrg || !newFolderName.trim() || creatingFolder) return
    setCreatingFolder(true)
    try {
      await filesApi.createFolder(currentOrg.id, newFolderName.trim(), currentFolderId)
      setNewFolderName('')
      setNewFolderOpen(false)
      await load()
    } catch {
      toast(tr("Failed to create folder"), 'error')
    } finally {
      setCreatingFolder(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      if (deleteTarget.type === 'folder') await filesApi.deleteFolder(deleteTarget.id)
      else await filesApi.deleteFile(deleteTarget.id)
      setDeleteTarget(null)
      await load()
      toast(tr("{{value1}} deleted", { value1: tr(deleteTarget.type === 'folder' ? 'Folder' : 'File') }), 'info')
    } catch {
      toast(tr("Failed to delete"), 'error')
    } finally {
      setDeleting(false)
    }
  }

  const download = async (file: StoredFile) => {
    try {
      await downloadStoredFile(file)
    } catch (error) {
      toast(error instanceof ApiError ? error.message : tr("Failed to download file"), 'error')
    }
  }

  const handleRename = async () => {
    if (!renameTarget || !renameValue.trim() || renaming) return
    setRenaming(true)
    try {
      if (renameTarget.type === 'folder') await filesApi.renameFolder(renameTarget.id, renameValue.trim())
      else {
        const name = renameValue.trim()
        await filesApi.renameFile(renameTarget.id, networkProjects && !/\.json$/i.test(name) ? `${name}.json` : name)
      }
      setRenameTarget(null)
      await load()
    } catch (error) {
      toast(networkProjects && error instanceof ApiError ? tr(error.message) : tr("Failed to rename"), 'error')
    } finally {
      setRenaming(false)
    }
  }

  return (
    <div onDragOver={e => { e.preventDefault(); if(canCreate && previewFile === null) setDragOver(true) }} onDragLeave={() => setDragOver(false)}
      onDrop={e => { e.preventDefault(); setDragOver(false); if (canCreate) void handleUpload(e.dataTransfer.files) }}>

      <input ref={replacementInputRef} type="file" accept={networkProjects ? '.json' : undefined} className="hidden" aria-label={tr('Update file')}
        onChange={e => { const file = e.target.files?.[0]; if (file) void handleReplace(file); e.target.value = '' }} />
      {/* Header */}
      <div className="flex items-start justify-between mb-5 gap-4 flex-wrap">
        <div>
          <h1 className="workspace-title text-balance text-ink-primary">{tr(networkProjects ? 'Network projects' : 'Files')}</h1>
          {networkProjects
            ? <p className="mt-1 text-sm text-pretty text-ink-muted">{tr('Keep network designs and plans as JSON files for this organization.')}</p>
            : <div className="flex items-center gap-1 mt-1 flex-wrap">
            {breadcrumbs.map((crumb, i) => (
              <span key={crumb.id ?? 'root'} className="flex items-center gap-1">
                {i > 0 && <ChevronRight size={12} className="text-ink-muted" />}
                <button onClick={() => jumpTo(i)}
                  className={`text-xs font-mono transition-colors ${i === breadcrumbs.length - 1 ? 'text-ink-primary' : 'text-ink-muted hover:text-ink-secondary'}`}>
                  {crumb.id === undefined ? tr('Files') : crumb.name}
                </button>
              </span>
            ))}
          </div>}
        </div>
        <div className="flex items-center gap-2">
          {!networkProjects && <button onClick={() => setNewFolderOpen(true)} disabled={!canCreate}
            title={canCreate ? undefined : tr("Your organization role does not permit changes to this resource.")}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-navy-800 border border-edge-default text-ink-secondary text-xs hover:text-ink-primary hover:border-edge-strong transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
            <FolderPlus size={14} />  {tr("New Folder")} </button>}
          <input ref={fileInputRef} type="file" multiple accept={networkProjects ? '.json' : undefined} className="hidden" disabled={!canCreate}
            onChange={e => { if (e.target.files) void handleUpload(e.target.files); e.target.value = '' }} />
          <button onClick={() => fileInputRef.current?.click()} disabled={uploading || !canCreate}
            title={canCreate ? undefined : tr("Your organization role does not permit changes to this resource.")}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-sm font-medium transition-all disabled:opacity-50"
            style={{ boxShadow: '0 1px 12px rgba(37,99,235,0.3)' }}>
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            {uploading ? tr("Uploading…") : tr(networkProjects ? 'Add JSON files' : 'Upload')}
          </button>
        </div>
      </div>

      {networkProjects && (
        <section aria-labelledby="network-architect-heading" className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-edge-default bg-navy-800 p-4 sm:p-5">
          <div className="flex min-w-0 items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-blue-500/10 text-blue-400">
              <Network size={19} aria-hidden="true" />
            </div>
            <div>
              <h2 id="network-architect-heading" className="font-semibold text-balance text-ink-primary">Network Architect</h2>
              <p className="mt-0.5 max-w-xl text-sm text-pretty text-ink-muted">{tr('Download a JSON file and import it into the editor. After exporting your changes, use Update file to replace the saved copy.')}</p>
            </div>
          </div>
          <a href="https://network-architect.lewanmordor.workers.dev/" target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg border border-edge-default px-3 py-2 text-sm font-medium text-ink-primary hover:border-blue-500 hover:text-blue-400 focus-visible:outline-2 focus-visible:outline-blue-500">
            {tr('Open Network Architect')} <ExternalLink size={15} aria-hidden="true" />
          </a>
        </section>
      )}

      <p className="mb-3 text-xs text-ink-muted">{tr(networkProjects ? 'JSON files up to 10 MiB each' : 'Maximum file size: 8 GiB')}</p>

      {failedProjects.length > 0 && (
        <ul role="status" className="mb-4 space-y-1 rounded-lg border border-red-500/30 p-3 text-sm text-ink-primary">
          {failedProjects.map((file, index) => <li key={index} className="wrap-anywhere"><strong>{file.name}</strong> · {file.message}</li>)}
        </ul>
      )}

      {dragOver && (
        <div className="fixed inset-0 z-40 bg-blue-500/10 border-4 border-dashed border-blue-500 flex items-center justify-center pointer-events-none">
          <p className="text-blue-300 text-lg font-medium">{tr("Drop files to upload")}</p>
        </div>
      )}

      {(loading || (!loadFailed && folderHistory.path !== folderPath)) ? (
        <div className="flex items-center justify-center py-20"><Loader2 size={20} className="animate-spin text-ink-muted" /></div>
      ) : loadFailed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-edge-default bg-navy-800 p-4 text-sm">
          <p className="text-ink-secondary">{tr('Failed to load files')}</p>
          <button type="button" onClick={() => void load()} className="font-medium text-blue-400 hover:underline">{tr('Retry')}</button>
        </div>
      ) : folders.length === 0 && files.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3 border-2 border-dashed border-edge-subtle rounded-xl">
          <Folder size={28} className="text-ink-muted opacity-40" />
          <p className="text-sm text-ink-muted">{tr(networkProjects ? 'No network projects yet' : 'This folder is empty')}</p>
          {(!networkProjects || canCreate) && <p className="px-3 text-center text-xs text-ink-muted">{tr(networkProjects ? 'Export a project from Network Architect, then add its JSON file here.' : 'Drag files here, or use the Upload button above')}</p>}
        </div>
      ) : (
        <div className={networkProjects ? 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3'}>
          {folders.map(folder => (
            <div key={folder.id} {...contextItem("folders", folder.id, folder.name)} className="relative group">
              <button data-context-action={tr("Open folder")} onClick={() => openFolder(folder)}
                className="w-full flex flex-col items-center gap-2 p-4 rounded-xl bg-navy-800 border border-edge-subtle hover:border-edge-strong hover:bg-navy-750 transition-colors">
                <Folder size={32} className="text-blue-400 fill-blue-400/20" />
                <p className="text-xs text-ink-primary truncate w-full text-center"><RecordIndex index={folder.sortIndex} />{folder.name}</p>
              </button>
              {canWrite('files', folder.id) && <>
                <ContextCommand label={tr("Rename")} run={() => { setRenameTarget({ type: 'folder', id: folder.id, name: folder.name }); setRenameValue(folder.name) }} />
                <ContextCommand label={tr("Move")} run={() => setMoveTarget({ type: 'folder', id: folder.id, name: folder.name, currentFolderId: folder.parentFolderId })} />
                <ContextCommand label={tr("Delete")} danger run={() => setDeleteTarget({ type: 'folder', id: folder.id, name: folder.name })} />
              </>}
              {canWrite('files', folder.id) && <button onClick={() => setMenuOpenId(menuOpenId === folder.id ? null : folder.id)}
                className="absolute top-2 right-2 p-1 rounded-md text-ink-muted hover:text-ink-primary hover:bg-navy-700 opacity-0 group-hover:opacity-100 transition-opacity">
                <MoreVertical size={13} />
              </button>}
              {canWrite('files', folder.id) && menuOpenId === folder.id && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setMenuOpenId(null)} />
                  <div className="absolute top-8 right-2 z-40 w-36 bg-navy-750 border border-edge-default rounded-lg shadow-2xl overflow-hidden">
                    <button onClick={() => { setRenameTarget({ type: 'folder', id: folder.id, name: folder.name }); setRenameValue(folder.name); setMenuOpenId(null) }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs text-ink-secondary hover:bg-navy-700 transition-colors">
                      <Edit2 size={12} />  {tr("Rename")} </button>
                    <button onClick={() => { setMoveTarget({ type: 'folder', id: folder.id, name: folder.name, currentFolderId: folder.parentFolderId }); setMenuOpenId(null) }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs text-ink-secondary hover:bg-navy-700 transition-colors">
                      <FolderInput size={12} />  {tr("Move")} </button>
                    <button onClick={() => { setDeleteTarget({ type: 'folder', id: folder.id, name: folder.name }); setMenuOpenId(null) }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-400 hover:bg-navy-700 transition-colors">
                      <Trash2 size={12} />  {tr("Delete")} </button>
                  </div>
                </>
              )}
            </div>
          ))}

          {files.map(file => {
            const previewable = !networkProjects && getPreviewKind(file.name, file.mimeType) !== 'none'
            return (
              <div key={file.id} {...contextItem("files", file.id, file.name)} className="relative group transition transition-all hover:scale-[1.05] border-blue-500 rounded-xl hover:border-1">
                <div title={file.name}
                  className={`w-full flex flex-col items-center gap-2 p-3 sm:p-4 rounded-xl bg-navy-800 border border-edge-subtle transition-colors ${previewable ? 'hover:border-edge-strong hover:bg-navy-750' : 'cursor-default'}`}>
                  <div className="flex flex-wrap justify-center order-1">
                    {!networkProjects && canRead('assets') && (canWrite('files', file.id) || file.assetIds?.some(id => canRead('assets', id))) &&
                      <button data-context-action={tr('Linked Assets')} title={tr('Linked Assets')} aria-label={tr('Linked Assets')}
                        onClick={() => setLinksId(file.id)} className="rounded-lg p-2 text-ink-link hover:bg-navy-700">
                        <Link2 size={13} />
                      </button>}
                    {previewable && (
                      <button data-context-action={tr("Preview")} onClick={() => openPreview(file)} title={tr("Preview")}
                      className="cursor-pointer p-2 rounded-lg text-ink-muted hover:text-blue-400 hover:bg-navy-700 transition transition-all hover:scale-[1.4]">
                        <Eye size={13} className='text-green-500' />
                      </button>
                    )}
                    <button data-context-action={tr("Download")} onClick={() => void download(file)} title={tr("Download")} aria-label={tr('Download')}
                    className="cursor-pointer p-2 rounded-lg text-ink-muted hover:text-blue-400 hover:bg-navy-700 transition transition-all hover:scale-[1.4]">
                      <Download size={13} className='text-indigo-500' />
                    </button>
                    {canWrite('files', file.id) && <button data-context-action={tr("Update file")} disabled={uploading} title={tr('Update file')} aria-label={tr('Update file')} onClick={() => { replacementTarget.current = file; replacementInputRef.current?.click() }}
                      className="p-2 rounded-lg text-blue-400 hover:bg-navy-700 disabled:opacity-50">
                      <Upload size={13} /></button>}
                    {canWrite('files', file.id) && <button data-context-action={tr("Delete")} data-context-danger="true" onClick={() => setDeleteTarget({ type: 'file', id: file.id, name: file.name })} title={tr("Delete")} aria-label={tr('Delete')}
                    className="cursor-pointer p-2 rounded-lg text-ink-muted hover:text-red-400 hover:bg-navy-700 transition transition-all hover:scale-[1.4]">
                      <Trash2 size={13} className='text-red-500' />
                    </button>}
                    {canWrite('files', file.id) && <button data-context-action={tr("Rename")} onClick={() => { setRenameTarget({ type: 'file', id: file.id, name: file.name }); setRenameValue(file.name) }} title={tr("Rename")} aria-label={tr('Rename')}
                    className="cursor-pointer p-2 rounded-lg text-ink-muted hover:text-blue-400 hover:bg-navy-700 transition transition-all hover:scale-[1.4]">
                      <Edit2 size={13} className='text-orange-500' />
                    </button>}
                    {!networkProjects && canWrite('files', file.id) && <button data-context-action={tr("Move")} onClick={() => setMoveTarget({ type: 'file', id: file.id, name: file.name, currentFolderId: file.folderId })} title={tr("Move")}
                    className="cursor-pointer p-2 rounded-lg text-ink-muted hover:text-blue-400 hover:bg-navy-700 transition transition-all hover:scale-[1.4]">
                      <FolderInput size={13} className='text-gray-400' />
                    </button>}
                  </div>

                  <div onClick={previewable ? () => openPreview(file) : undefined} className={`flex w-full flex-col items-center justify-center gap-2 ${previewable ? 'cursor-pointer' : ''}`}>
                    {networkProjects ? <FileCode size={18} className="text-blue-400" aria-hidden="true" /> : iconFor(file)}
                    <p className="text-xs text-ink-primary truncate w-full text-center px-1"><CommentCount resource="files" recordId={file.id} /><RecordIndex index={file.sortIndex} />{file.name}</p>
                    <p className="text-xs tabular-nums text-ink-muted">{formatFileSize(file.size)}</p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {linkTarget && currentOrg && canRead('assets') && canRead('files', linkTarget.id) &&
        <FileAssetsDialog key={linkTarget.id} file={linkTarget} orgId={currentOrg.id} close={() => setLinksId(undefined)}
          saved={assetIds => {
            setFiles(previous => previous.map(f => f.id === linkTarget.id ? { ...f, assetIds } : f))
            setLinksId(undefined)
          }} />}
      {newFolderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !creatingFolder && setNewFolderOpen(false)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div className="relative bg-navy-800 border border-edge-strong rounded-2xl shadow-2xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-ink-primary">{tr("New Folder")}</h2>
              <button onClick={() => setNewFolderOpen(false)} disabled={creatingFolder} className="text-ink-muted hover:text-ink-primary disabled:opacity-40"><X size={14} /></button>
            </div>
            <input value={newFolderName} onChange={e => setNewFolderName(e.target.value)} placeholder={tr("Folder name")} autoFocus disabled={creatingFolder} maxLength={200}
              onKeyDown={e => { if (e.key === 'Enter') handleCreateFolder() }}
              className="w-full px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-ink-primary text-sm placeholder:text-ink-muted focus:outline-none focus:border-blue-500 disabled:opacity-50 mb-4" />
            <div className="flex gap-2 justify-end">
              <button onClick={() => setNewFolderOpen(false)} disabled={creatingFolder} className="px-3.5 py-1.5 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs border border-edge-default transition-colors disabled:opacity-40">{tr("Cancel")}</button>
              <button onClick={handleCreateFolder} disabled={creatingFolder || !newFolderName.trim()}
                className="px-3.5 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-xs font-medium transition-colors disabled:opacity-50 flex items-center gap-1.5">
                {creatingFolder && <Loader2 size={11} className="animate-spin" />}  {tr("Create")} </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !deleting && setDeleteTarget(null)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div className="relative bg-navy-800 border border-red-500/30 rounded-2xl shadow-2xl w-full max-w-sm p-6" onClick={e => e.stopPropagation()}>
            <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto mb-4"><Trash2 size={18} className="text-red-400" /></div>
            <h3 className="text-sm font-semibold text-ink-primary text-center mb-1">{tr("Delete")} {deleteTarget.type === 'folder' ? tr("Folder") : tr("File")}</h3>
            <p className="text-xs text-ink-muted text-center mb-5">
               {tr("Delete")} <span className="text-ink-primary font-mono">{deleteTarget.name}</span>?
              {deleteTarget.type === 'folder' && tr(' Everything inside it will be deleted too.')}  {tr("This cannot be undone.")} </p>
            <div className="flex gap-2">
              <button onClick={() => setDeleteTarget(null)} disabled={deleting} className="flex-1 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs transition-colors border border-edge-default disabled:opacity-40">{tr("Cancel")}</button>
              <button onClick={handleDelete} disabled={deleting} className="flex-1 py-2 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-medium transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5">
                {deleting && <Loader2 size={12} className="animate-spin" />} {deleting ? tr("Deleting…") : tr("Delete")}
              </button>
            </div>
          </div>
        </div>
      )}

      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !renaming && setRenameTarget(null)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div className="relative bg-navy-800 border border-edge-strong rounded-2xl shadow-2xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-ink-primary">{tr("Rename")} {renameTarget.type === 'folder' ? tr("Folder") : tr("File")}</h2>
              <button onClick={() => setRenameTarget(null)} disabled={renaming} className="text-ink-muted hover:text-ink-primary disabled:opacity-40"><X size={14} /></button>
            </div>
            <input value={renameValue} onChange={e => setRenameValue(e.target.value)} autoFocus disabled={renaming}
              aria-label={tr(renameTarget.type === 'folder' ? 'Folder name' : 'File name')}
              maxLength={renameTarget.type === 'folder' ? 200 : networkProjects ? 240 : 260}
              onKeyDown={e => { if (e.key === 'Enter') handleRename() }}
              className="w-full px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-ink-primary text-sm focus:outline-none focus:border-blue-500 disabled:opacity-50 mb-4" />
            <div className="flex gap-2 justify-end">
              <button onClick={() => setRenameTarget(null)} disabled={renaming} className="px-3.5 py-1.5 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs border border-edge-default transition-colors disabled:opacity-40">{tr("Cancel")}</button>
              <button onClick={handleRename} disabled={renaming || !renameValue.trim()}
                className="px-3.5 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-xs font-medium transition-colors disabled:opacity-50 flex items-center gap-1.5">
                {renaming && <Loader2 size={11} className="animate-spin" />}  {tr("Save")} </button>
            </div>
          </div>
        </div>
      )}

      {moveTarget && currentOrg && (
        <MoveModal
          target={moveTarget}
          organizationId={currentOrg.id}
          onClose={() => setMoveTarget(null)}
          onMoved={load}
        />
      )}

      {previewFile && <FilePreviewModal key={previewFile.id} file={previewFile} canEdit={canWrite('files', previewFile.id)}
        onClose={() => closeWorkspacePanel('file')}
        onSaved={updated => {
          setFiles(items => items.map(item => item.id === updated.id ? updated : item))
          toast(tr('File updated'))
        }} />}
    </div>
  )
}

function MoveModal({ target, organizationId, onClose, onMoved }: {
  target: { type: 'file' | 'folder'; id: string; name: string; currentFolderId?: string }
  organizationId: string
  onClose: () => void
  onMoved: () => Promise<void>
}) {
  useLocale()
  const [allFolders, setAllFolders] = useState<FileFolder[] | null>(null)
  const [selectedFolderId, setSelectedFolderId] = useState<string | undefined>(target.currentFolderId)
  const [moving, setMoving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function loadAll() {
      const collected: FileFolder[] = []
      const queue: (string | undefined)[] = [undefined]
      while (queue.length > 0) {
        const parentId = queue.shift()
        const children = await filesApi.getFolders(organizationId, parentId)
        collected.push(...children)
        queue.push(...children.map(c => c.id))
      }
      setAllFolders(collected)
    }
    void loadAll()
  }, [organizationId])

  const isDescendantOfTarget = (folderId: string): boolean => {
    if (target.type !== 'folder' || !allFolders) return false
    if (folderId === target.id) return true
    let current = allFolders.find(f => f.id === folderId)
    while (current?.parentFolderId) {
      if (current.parentFolderId === target.id) return true
      current = allFolders.find(f => f.id === current!.parentFolderId)
    }
    return false
  }

  const submit = async () => {
    if (moving) return
    setMoving(true)
    setError(null)
    try {
      if (target.type === 'folder') await filesApi.moveFolder(target.id, selectedFolderId)
      else await filesApi.moveFile(target.id, selectedFolderId)
      await onMoved()
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tr("Failed to move"))
    } finally {
      setMoving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !moving && onClose()}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative bg-navy-800 border border-edge-strong rounded-2xl shadow-2xl w-full max-w-sm max-h-[70vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-edge-subtle flex-shrink-0">
          <h2 className="text-sm font-semibold text-ink-primary">{tr("Move \"")}{target.name}"</h2>
          <button onClick={onClose} disabled={moving} className="text-ink-muted hover:text-ink-primary disabled:opacity-40"><X size={14} /></button>
        </div>
        <div className="flex-1 overflow-y-auto py-1">
          {allFolders === null ? (
            <div className="flex items-center justify-center py-8"><Loader2 size={18} className="animate-spin text-ink-muted" /></div>
          ) : (
            <>
              <button onClick={() => setSelectedFolderId(undefined)}
                className={`w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-xs hover:bg-navy-700 transition-colors ${selectedFolderId === undefined ? 'text-blue-400 bg-navy-700/60' : 'text-ink-secondary'}`}>
                <Folder size={13} />  {tr("Root")} {selectedFolderId === undefined && <Check size={11} className="ml-auto" />}
              </button>
              {allFolders.filter(f => !isDescendantOfTarget(f.id)).map(f => (
                <button key={f.id} onClick={() => setSelectedFolderId(f.id)}
                  className={`w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-xs hover:bg-navy-700 transition-colors ${selectedFolderId === f.id ? 'text-blue-400 bg-navy-700/60' : 'text-ink-secondary'}`}>
                  <Folder size={13} /> {f.name}
                  {selectedFolderId === f.id && <Check size={11} className="ml-auto" />}
                </button>
              ))}
            </>
          )}
        </div>
        {error && <p className="px-5 pt-2 text-[11px] text-red-400 flex-shrink-0">{error}</p>}
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-edge-subtle bg-navy-900/40 flex-shrink-0">
          <button onClick={onClose} disabled={moving} className="px-3.5 py-1.5 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs border border-edge-default transition-colors disabled:opacity-40">{tr("Cancel")}</button>
          <button onClick={submit} disabled={moving || allFolders === null}
            className="px-3.5 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-xs font-medium transition-colors disabled:opacity-50 flex items-center gap-1.5">
            {moving && <Loader2 size={11} className="animate-spin" />}  {tr("Move Here")} </button>
        </div>
      </div>
    </div>
  )
}
