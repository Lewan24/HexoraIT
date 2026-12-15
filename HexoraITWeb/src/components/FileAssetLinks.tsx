import { useEffect, useState } from 'react'
import { Download, Eye, X } from 'lucide-react'
import { assetsApi, filesApi } from '../api/resources'
import type { Asset, StoredFile } from '../api/types'
import { useApp } from '../context/useApp'
import { tr } from '../i18n'
import { downloadStoredFile } from '../lib/downloadStoredFile'
import { formatFileSize, getPreviewKind } from '../lib/filePreview'
import { useDialogFocus } from '../lib/useDialogFocus'
import AssetPicker from './AssetPicker'
import LinkedAsset from './LinkedAsset'
import FilePreviewModal from './FilePreviewModal'

const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-edge-default px-3 text-sm text-ink-link hover:bg-navy-700 disabled:opacity-50'

export function FileAssetsDialog({ file, orgId, close, saved }: {
  file: StoredFile
  orgId: string
  close: () => void
  saved: (ids: string[]) => void
}) {
  const { canWrite, canRead } = useApp()
  const dialog = useDialogFocus()
  const [assets, setAssets] = useState<Asset[]>()
  const [ids, setIds] = useState(file.assetIds ?? [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const writable = canWrite('files', file.id)

  useEffect(() => {
    let active = true
    assetsApi.getAll(orgId).then(result => { if (active) setAssets(result) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [orgId])

  const save = async () => {
    if (!assets || busy || !writable) return
    setBusy(true)
    setError(false)
    try {
      await filesApi.setAssets(file.id, ids)
      saved(ids)
    } catch { setError(true) }
    finally { setBusy(false) }
  }
  const linked = assets?.filter(a => file.assetIds?.includes(a.id) && canRead('assets', a.id))
  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4"
    onClick={event => { if (!busy && event.target === event.currentTarget) close() }}>
    <div role="dialog" aria-modal="true" aria-labelledby="file-links-title" tabIndex={-1} ref={dialog}
      onKeyDown={event => { if (!busy && event.key === 'Escape') close() }}
      className="max-h-[90dvh] w-full max-w-xl space-y-4 overflow-auto rounded-xl border border-edge-default bg-navy-800 p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 id="file-links-title" className="min-w-0 wrap-anywhere font-semibold text-ink-primary">{file.name}</h2>
        <button className={button} disabled={busy} onClick={close} aria-label={tr('Close')}><X size={16} /></button>
      </div>
      {error && <p role="alert" className="text-sm text-red-400">{tr(assets ? 'Failed to update file' : 'Failed to load organization data')}</p>}
      {!assets && !error && <p role="status">{tr('Loading…')}</p>}
      {!!linked?.length && <div className="flex flex-wrap gap-2">
        {linked.map(asset => <LinkedAsset key={asset.id} asset={asset} />)}
      </div>}
      {assets && (!assets.length || (!writable && !linked?.length)) && <p role="status">{tr('No records found.')}</p>}
      {writable && !!assets?.length && <>
        <AssetPicker options={assets} assetIds={ids} setAssetIds={setIds} busy={busy} />
        <div className="flex justify-end gap-2">
          <button className={button} onClick={close} disabled={busy}>{tr('Cancel')}</button>
          <button className={button} onClick={save} disabled={busy}>{tr(busy ? 'Saving…' : 'Save Changes')}</button>
        </div>
      </>}
    </div>
  </div>
}

function Photo({ file, open }: { file: StoredFile; open: () => void }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let active = true
    let src = ''
    filesApi.getContent(file.id).then(({ blob }) => {
      if (!active || blob.size > 8 * 1024 * 1024) return
      src = URL.createObjectURL(blob)
      setUrl(src)
    }).catch(() => { /* Keep the preview action available. */ })
    return () => { active = false; if (src) URL.revokeObjectURL(src) }
  }, [file.id])
  return <button className="block min-w-0 overflow-hidden rounded-lg bg-navy-700 text-xs text-ink-link" onClick={open}>
    {url ? <img src={url} alt={file.name} className="aspect-square w-full object-contain" onError={() => setUrl('')} /> :
      <span className="block truncate p-2">{file.name}</span>}
  </button>
}

export function AssetFiles({ orgId, assetId, photosOnly = false }: { orgId: string; assetId: string; photosOnly?: boolean }) {
  const { canRead, canWrite, toast } = useApp()
  const [files, setFiles] = useState<StoredFile[]>()
  const [failed, setFailed] = useState(false)
  const [previewId, setPreviewId] = useState<string>()
  useEffect(() => {
    let active = true
    filesApi.forAsset(orgId, assetId).then(result => { if (active) setFiles(result) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [orgId, assetId])

  if (photosOnly && (!files || failed)) return null
  if (failed) return <p role="alert" className="text-sm text-amber-400">{tr('Failed to load files')}</p>
  if (!files) return <p role="status">{tr('Loading…')}</p>
  const visible = files.filter(f => canRead('files', f.id) && f.assetIds?.includes(assetId))
  if (photosOnly) {
    const photos = visible.filter(f => ['image/png', 'image/jpeg', 'image/webp'].includes(f.mimeType) && f.size <= 8 * 1024 * 1024).slice(0, 3)
    if (!photos.length) return null
    const photo = photos.find(p => p.id === previewId)
    return <section className="rounded-xl border border-edge-default bg-navy-800 p-4">
      <h3 className="mb-3 text-sm font-medium text-ink-primary">{tr('Equipment photos')}</h3>
      <div className="grid grid-cols-3 gap-2">
        {photos.map(f => <Photo key={f.id} file={f} open={() => setPreviewId(f.id)} />)}
      </div>
      {photo && <FilePreviewModal key={photo.id} file={photo} canEdit={false} onClose={() => setPreviewId(undefined)} onSaved={() => {}} />}
    </section>
  }
  if (!visible.length) return <p role="status" className="text-sm text-ink-secondary">{tr('No records found.')}</p>
  const preview = visible.find(f => f.id === previewId)
  return <>
    <ul className="grid gap-3 lg:grid-cols-2">
      {visible.map(file => <li key={file.id} className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-edge-default bg-navy-800 p-4">
        <div className="min-w-0 flex-1 basis-44">
          <p className="wrap-anywhere text-sm font-medium text-ink-primary">{file.name}</p>
          <p className="text-xs text-ink-muted">{formatFileSize(file.size)}</p>
        </div>
        {getPreviewKind(file.name, file.mimeType) !== 'none' &&
          <button className={button} onClick={() => setPreviewId(file.id)}><Eye size={16} />{tr('Preview')}</button>}
        <button className={button} onClick={() => downloadStoredFile(file).catch(() => toast(tr('Failed to download file'), 'error'))}>
          <Download size={16} />{tr('Download')}
        </button>
      </li>)}
    </ul>
    {preview && <FilePreviewModal key={preview.id} file={preview} canEdit={canWrite('files', preview.id)}
      onClose={() => setPreviewId(undefined)} onSaved={updated => setFiles(files.map(f => f.id === updated.id ? updated : f))} />}
  </>
}
