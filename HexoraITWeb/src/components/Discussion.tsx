import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { AtSign, MessageCircle, RefreshCw, Send, ThumbsUp } from 'lucide-react'
import { config } from '../../config'
import { useApp } from '../context/useApp'
import { http } from '../api/http'
import { tr } from '../i18n'
import AdminDialog from './AdminDialog'

// Collect the mounted rows into bounded requests. Drop subscriptions on navigation.
type Listener = (count: number) => void
const listeners = new Map<string, Set<Listener>>()
const pending = new Map<string, Set<string>>()

function subscribeCount(base: string, id: string, update: Listener) {
  const path = base + '/' + id
  const group = listeners.get(path) ?? new Set<Listener>()
  listeners.set(path, group)
  group.add(update)
  let ids = pending.get(base)
  if (!ids) {
    ids = new Set()
    pending.set(base, ids)
    queueMicrotask(async () => {
      const rows = [...pending.get(base)!].filter(key => listeners.has(base + '/' + key))
      pending.delete(base)
      for (let i = 0; i < rows.length; i += 200) {
        const batch = rows.slice(i, i + 200)
        const targets = batch.map(key => listeners.get(base + '/' + key))
        try {
          const counts = await http.post<Record<string, number>>(base + '/counts', batch)
          batch.forEach((key, index) => targets[index]?.forEach(fn => fn(counts[key] ?? 0)))
        } catch {
          // A failed badge request must not block opening the record.
        }
      }
    })
  }
  ids.add(id)
  return () => {
    group.delete(update)
    if (!group.size) listeners.delete(path)
  }
}

export function CommentCount({ resource, recordId }: RecordRef) {
  const { currentOrg } = useApp()
  const base = currentOrg && !currentOrg.isArchived && config.appMode !== 'mock'
    ? '/discussions/' + currentOrg.id + '/' + resource : ''
  const [result, setResult] = useState<{ path: string; count: number }>()
  const path = base + '/' + recordId
  useEffect(() => {
    if (!base) return undefined
    return subscribeCount(base, recordId, count => setResult({ path, count }))
  }, [base, recordId, path])
  if (result?.path !== path || !result.count) return null
  return <span title={tr('Comments')} className="mr-1.5 inline-flex items-center gap-1 rounded-md bg-blue-500/10 px-1.5 py-0.5 align-middle text-[11px] font-medium tabular-nums text-ink-link">
    <MessageCircle size={12} aria-hidden="true"/><span className="sr-only">{tr('Comments')} </span>{result.count}
  </span>
}

type Person = { displayName: string; handle: string; client: boolean }
type Comment = { id: string; body: string; author: string; createdAt: string; likes: string[]; liked: boolean }
type Thread = { unread: { id: string; commentId?: string }[]; name: string; text: string; people: Person[]; comments: Comment[] }
type RecordRef = { resource: string; recordId: string }
export type InboxItem = RecordRef & { organizationId: string; organizationName: string; name: string; notices: { id: string; actor: string; commentId?: string; createdAt: string }[] }

export function MentionField({ resource, recordId, people, selectHandle, ...props }: ComponentProps<'textarea'> & {
  resource?: string; recordId?: string; people?: Person[]; selectHandle?: (alias: string, handle: string) => void
}) {
  const { currentOrg } = useApp()
  const [query, search] = useState<{ start: number; end: number; term: string }>()
  const [result, setResult] = useState<{ path: string; rows: Person[] | null }>()
  const field = useRef<HTMLTextAreaElement | null>(null)
  const path = '/discussions/' + currentOrg?.id + '/' + resource + '/' + (recordId || 'people')
  const active = !!query && (!!resource || !!people) && (!!currentOrg || !!people) && config.appMode !== 'mock'
  useEffect(() => {
    if (!active || people) return
    let live = true
    const load = recordId ? http.get<Thread>(path).then(data => data.people) : http.get<Person[]>(path)
    load.then(rows => { if (live) setResult({ path, rows }) })
      .catch(() => { if (live) setResult({ path, rows: null }) })
    return () => { live = false }
  }, [active, path, people, recordId])
  const rows = people ?? (result?.path === path ? result.rows : undefined)
  const matches = rows?.filter(p => (p.displayName + ' ' + p.handle).toLowerCase().includes(query?.term ?? ''))
  function inspect(el: HTMLTextAreaElement) {
    field.current = el
    const end = el.selectionStart
    const match = /(?:^|\s)@([\p{L}\p{N}_.-]*)$/u.exec(el.value.slice(0, end))
    search(match ? { start: end - match[1]!.length - 1, end, term: match[1]!.toLowerCase() } : undefined)
  }
  function alias(person: Person) {
    const name = person.handle.slice(0, -9)
    return rows?.some(other => other !== person && other.handle.slice(0, -9) === name) ? person.handle : name
  }
  function choose(person: Person) {
    const el = field.current
    if (!el || !query) return
    const handle = selectHandle ? alias(person) : person.handle
    const value = '@' + handle + ' '
    if (el.maxLength >= 0 && el.value.length + value.length - query.end + query.start > el.maxLength) return
    selectHandle?.(handle, person.handle)
    el.setRangeText(value, query.start, query.end, 'end')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.focus()
    search(undefined)
  }
  return <div className="min-w-0" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) search(undefined) }}>
    <textarea {...props} onChange={e => { props.onChange?.(e); inspect(e.currentTarget) }}
      onClick={e => inspect(e.currentTarget)} onKeyDown={e => {
        if (active && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); search(undefined) }
        else props.onKeyDown?.(e)
      }} />
    {active && <div className="mt-1 max-h-44 overflow-y-auto rounded-xl border border-edge-default bg-navy-900 p-1 text-xs shadow-lg motion-safe:animate-[fadeSlideIn_180ms_ease-out]">
      {matches?.map(p => <button key={p.handle} type="button" onMouseDown={e => e.preventDefault()} onClick={() => choose(p)}
        className="flex w-full items-center gap-2 rounded-lg p-2 text-left hover:bg-navy-700 focus:bg-navy-700">
        <AtSign size={16} className="shrink-0 text-blue-400"/>
        <span className="min-w-0 wrap-anywhere text-ink-primary">{p.displayName}
          <small className="block text-ink-muted">@{alias(p)}</small></span>
        {p.client && <span className="ml-auto text-ink-link">{tr('Client')}</span>}
      </button>)}
      {!matches?.length && <p className="p-2 text-ink-secondary" role="status">{tr(rows === undefined ? 'Loading...' : rows === null ? 'Operation failed' : 'No records found.')}</p>}
    </div>}
  </div>
}

export function Discussion({ resource, recordId, inbox }: RecordRef & { inbox?: InboxItem }) {
  const { currentOrg } = useApp()
  const orgId = inbox?.organizationId ?? (currentOrg?.isArchived ? undefined : currentOrg?.id)
  if (!orgId || config.appMode === 'mock') return null
  const path = '/discussions/' + orgId + '/' + resource + '/' + recordId
  return <Conversation key={path} path={path} inbox={inbox} />
}

function Conversation({ path, inbox }: { path: string; inbox?: InboxItem }) {
  const [thread, setThread] = useState<Thread>()
  const aliases = useRef(new Map<string,string>())
  const [draft, write] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState(false)
  const [revision, refresh] = useState(0)
  const conversation = useRef<HTMLElement>(null)
  const focus = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    http.get<Thread>(path).then(data => {
      if (!live) return
      setThread(data)
      listeners.get(path)?.forEach(update => update(data.comments.length))
      fail(false)
    }).catch(() => { if (live) { fail(true); setThread(undefined) } })
    return () => { live = false }
  }, [path, revision])
  const loaded = !!thread
  useEffect(() => {
    if (loaded && inbox) focus.current?.scrollIntoView({ block: 'center' })
  }, [loaded, inbox])
  useEffect(() => {
    const section = conversation.current
    if (!thread?.unread.length || !section) return
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).map(entry => entry.target)
      if (!visible.length || document.hidden) return
      const ids = thread.unread.filter(n => visible.some(node =>
        n.commentId ? node.getAttribute('data-comment') === n.commentId : node === section
      )).map(n => n.id)
      visible.forEach(node => observer.unobserve(node))
      if (ids.length) http.put(path + '/read', ids).then(() => {
        window.dispatchEvent(new Event('mentions-read'))
      }).catch(() => fail(true))
    })
    const watch = () => {
      observer.disconnect()
      if (document.hidden) return
      if (thread.unread.some(n => !n.commentId)) observer.observe(section)
      section.querySelectorAll('[data-comment]').forEach(node => {
        if (thread.unread.some(n => n.commentId === node.getAttribute('data-comment'))) observer.observe(node)
      })
    }
    watch()
    document.addEventListener('visibilitychange', watch)
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', watch) }
  }, [thread, path])
  async function act(run: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    try { await run(); refresh(v => v + 1) }
    catch { fail(true) }
    finally { setBusy(false) }
  }
  const send = () => draft.trim() && act(async () => {
    const body = draft.replace(/(^|\s)@([\p{L}\p{N}_.-]+)(?![\p{L}\p{N}_.#-])/gu, (token, space, alias) => {
      const name = alias.replace(/\.+$/, '')
      const handle = aliases.current.get(name)
      return handle ? space + '@' + handle + alias.slice(name.length) : token
    })
    await http.post(path, {body})
    listeners.get(path)?.forEach(update => update((thread?.comments.length ?? 0) + 1))
    aliases.current.clear()
    write('')
  })
  return <section ref={conversation} className="my-3 min-w-0 space-y-3 rounded-xl border border-edge-default bg-navy-900/50 p-3 text-left text-xs text-ink-primary sm:p-4">
    <div className="flex items-center gap-2">
      <MessageCircle size={16} className="text-blue-400"/>
      <h3 className="font-semibold">{tr('Comments')} {thread && '· ' + thread.comments.length}</h3>
      <button type="button" className="ml-auto rounded-lg p-2 hover:bg-navy-700" aria-label={tr('Refresh')} onClick={() => refresh(v => v + 1)}><RefreshCw size={14}/></button>
    </div>
    {error && <p role="alert" className="text-red-400">{tr('Operation failed')}</p>}
    {!thread && !error && <p role="status">{tr('Loading...')}</p>}
    {thread && <>
      {inbox && <div className="space-y-2 wrap-anywhere"><p className="text-ink-link">{inbox.organizationName}</p><strong>{thread.name}</strong>
        <p className="max-h-52 overflow-y-auto whitespace-pre-wrap text-ink-secondary">{thread.text}</p></div>}
      {thread.comments.map(comment => {
        const marked = (inbox?.notices ?? thread.unread).some(n => n.commentId === comment.id)
        return <div key={comment.id} data-comment={comment.id} ref={marked ? focus : undefined} className="border-t border-edge-subtle pt-3 wrap-anywhere motion-safe:animate-[fadeSlideIn_180ms_ease-out]">
          <div className="flex flex-wrap items-baseline gap-2"><strong className={marked ? 'text-blue-400' : ''}>{comment.author ?? tr('User')}</strong>
            <time className="text-[11px] text-ink-muted">{new Date(comment.createdAt).toLocaleString()}</time></div>
          <p className="my-2 whitespace-pre-wrap text-sm leading-relaxed">{comment.body.split(/(@[\p{L}\p{N}_.-]+#[0-9a-f]{8})/gu).map((part,i) =>
            i % 2 ? <span key={i} title={part} className="rounded bg-blue-500/10 px-1 text-ink-link">{part.slice(0,-9)}</span> : part)}</p>
          <button type="button" disabled={busy} aria-pressed={comment.liked} aria-label={tr('Agree')} title={comment.likes.join(', ') || tr('Agree')}
            onClick={() => act(() => http.put(path + '/' + comment.id + '/like?liked=' + !comment.liked))}
            className="inline-flex items-center gap-2 rounded-full border border-edge-default px-3 py-2 text-ink-secondary hover:bg-navy-700 aria-pressed:border-blue-500 aria-pressed:text-blue-400 motion-safe:transition-transform active:scale-95">
            <ThumbsUp size={14}/> {comment.likes.length || tr('Agree')}
          </button>
          {comment.likes.length > 0 && <span className="ml-2 text-ink-muted">{comment.likes.join(', ')}</span>}
        </div>
      })}
      <MentionField people={thread.people} selectHandle={(name, handle) => aliases.current.set(name, handle)} rows={3} disabled={busy}
        className="block w-full resize-y rounded-xl border border-edge-default bg-navy-800 p-3 text-sm text-ink-primary focus:border-blue-500"
        aria-label={tr('Add comment')} placeholder={tr('Write a comment or type @ to mention someone')} maxLength={4000}
        value={draft} onChange={e => write(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send() } }}/>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <p className="mr-auto flex-1 basis-44 text-ink-muted">{tr('Everyone with access, including clients, can read this conversation.')}</p>
        <button type="button" disabled={busy || !draft.trim()} onClick={() => void send()}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 font-medium text-white hover:bg-blue-500 disabled:opacity-50"><Send size={14}/>{tr('Send')}</button>
      </div>

    </>}
  </section>
}

export function DiscussionDialog({ item, close, inbox, openRecord }: { openRecord?: () => void; item: RecordRef; close: () => void; inbox?: InboxItem }) {
  return <AdminDialog title={tr('Comments')} close={close} busy={false}>
    {openRecord && <button className="audit-button" onClick={openRecord}>{tr("Open details")}</button>}
    <Discussion {...item} inbox={inbox}/>
  </AdminDialog>
}

export function DiscussionButton(item: RecordRef) {
  const [open, show] = useState(false)
  if (config.appMode === 'mock') return null
  return <>
    <button type="button" className="inline-flex items-center gap-2 rounded-lg p-2 text-xs text-ink-link hover:bg-navy-700"
      aria-label={tr('Comments')} title={tr('Comments')} onClick={() => show(true)}>
      <MessageCircle size={16}/><span className="sr-only sm:not-sr-only">{tr('Comments')}</span>
    </button>
    {open && <DiscussionDialog item={item} close={() => show(false)}/>}
  </>
}
