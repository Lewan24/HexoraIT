import { photoIds } from "../lib/photoIds"
import { useEffect, useRef, useState } from 'react'
import { ImagePlus, RefreshCw, Loader2, X } from 'lucide-react'
import { v7 } from 'uuid'
import { http } from '../api/http'
import type { PhotoChange } from '../api/types'
import { tr } from '../i18n'

const jpeg = 'data:image/jpeg;base64,'
const types = ['image/jpeg', 'image/png', 'image/webp']

async function prepare(file: File): Promise<PhotoChange> {
  if (!types.includes(file.type) || file.size > 10 * 1024 * 1024) throw Error()
  const header = String.fromCharCode(...new Uint8Array(await file.slice(0, 12).arrayBuffer()))
  if (!(header.startsWith('\xff\xd8\xff') || header.startsWith('\x89PNG\r\n\x1a\n') ||
        (header.startsWith('RIFF') && header.endsWith('WEBP')))) throw Error()
  const image = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1800 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    let data = canvas.toDataURL('image/jpeg', 0.87)
    if (data.length > 2600000) data = canvas.toDataURL('image/jpeg', 0.65)
    if (!data.startsWith(jpeg) || data.length > 2600000) throw Error()
    return { id: v7(), content: data.slice(jpeg.length) }
  } finally { image.close() }
}

function Thumbnail({ path, content, preview }: { path: string; content?: string | null; preview: (url: string) => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [src, setSrc] = useState(content ? jpeg + content : '')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (content) return
    let active = true
    let url = ''
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return
      observer.disconnect()
      http.getBlob(path).then(blob => {
        if (active) {
          url = URL.createObjectURL(blob)
          setSrc(url)
        }
      }).catch(() => { if (active) setFailed(true) })
    })
    observer.observe(ref.current!)
    return () => { active = false; observer.disconnect(); if (url) URL.revokeObjectURL(url) }
  }, [path, content])
  return <button type="button" ref={ref} aria-label={tr('Preview photo')} disabled={!src || failed}
    className="grid h-20 w-24 place-items-center overflow-hidden rounded-lg border border-edge-default bg-navy-900 text-xs text-ink-muted hover:border-blue-500"
    onClick={() => preview(src)}>
    {failed ? tr('Photo unavailable') : src ? <img alt="" className="h-20 w-24 object-cover" src={src} onError={() => setFailed(true)}/> : <Loader2 className="animate-spin" size={16}/>}
  </button>
}

interface Props {
  resource?: 'tasks' | 'incidents' | 'assets'
  taskId?: string
  ids?: string[]
  changes?: PhotoChange[]
  onChange?: (changes: PhotoChange[]) => void
  onBusy?: (busy: boolean) => void
  disabled?: boolean
}

export default function TaskPhotos({ resource = 'tasks', taskId, ids, changes = [], onChange, onBusy, disabled }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const replace = useRef<string | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const visible = photoIds(ids, changes)
  if (!onChange && !visible.length) return null

  async function add(files: File[]) {
    if (!files.length || !onChange) return
    setError('')
    const previous = replace.current
    if (files.length + visible.length > (previous ? 6 : 5)) { setError(tr('Attach up to 5 photos.')); return }
    onBusy?.(true)
    try {
      const next = changes.filter(c => c.id !== previous)
      if (previous && ids?.includes(previous)) next.push({ id: previous, content: null })
      for (const file of files) next.push(await prepare(file))
      onChange(next)
    } catch { setError(tr('Choose JPEG, PNG or WebP photos up to 10 MB each.')) }
    finally { onBusy?.(false) }
  }

  return <div className="space-y-2 text-xs">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="font-medium text-ink-secondary">{tr('Photos')} · {visible.length}{onChange && ' / 5'}</span>
      {onChange && <>
        <input ref={input} hidden type="file" multiple accept={types.join(',')} onChange={e => {
          void add(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}/>
        <button type="button" disabled={disabled || visible.length >= 5} onClick={() => { replace.current = null; input.current!.multiple = true; input.current?.click() }}
          className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-edge-default px-3 text-ink-link hover:bg-navy-700 disabled:opacity-50">
          <ImagePlus size={16}/>{tr('Add photos')}
        </button>
      </>}
    </div>
    {onChange && <p className="text-ink-muted">{tr('JPEG, PNG, WebP · 10 MB per photo')}</p>}
    {error && <p role="alert" className="text-red-400">{error}</p>}
    <div className="flex flex-wrap gap-2">
      {visible.map(id => <div key={id} className="relative">
        <Thumbnail path={'/' + resource + '/' + taskId + '/photos/' + id} content={changes.find(c => c.id === id)?.content}
          preview={url => { setPreview(url); dialog.current?.showModal() }}/>
        {onChange && resource === 'assets' && <button type="button" disabled={disabled} aria-label={tr('Replace photo')} title={tr('Replace photo')}
          className="absolute left-1 top-1 rounded-full bg-black/75 p-1.5 text-white hover:bg-blue-600"
          onClick={() => { replace.current = id; input.current!.multiple = false; input.current?.click() }}><RefreshCw size={14}/></button>}
        {onChange && <button type="button" disabled={disabled} aria-label={tr('Remove photo')}
          className="absolute right-1 top-1 rounded-full bg-black/75 p-1.5 text-white hover:bg-red-600"
          onClick={() => {
            setError('')
            onChange(ids?.includes(id) ? [...changes, { id, content: null }] : changes.filter(c => c.id !== id))
          }}><X size={14}/></button>}
      </div>)}
    </div>
    <dialog ref={dialog} aria-label={tr('Preview photo')} onClose={() => setPreview('')}
      className="m-auto max-h-[94dvh] max-w-[96vw] rounded-xl bg-black backdrop:bg-black/80">
      <button type="button" className="absolute right-2 top-2 rounded-full bg-black/80 p-2 text-white" aria-label={tr('Close')} onClick={() => dialog.current?.close()}><X size={20}/></button>
      {preview && <img src={preview} alt={tr('Preview photo')} className="max-h-[92dvh] max-w-[94vw] object-contain"/>}
    </dialog>
  </div>
}
