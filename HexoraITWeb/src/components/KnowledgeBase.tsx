import { CommentCount, Discussion } from './Discussion'
import { ProcedureSteps, ReviewEditor, ReviewLabel, ReviewPanel } from './ArticleReview'
import { articleSettings, reviewStatus } from '../lib/articleReviews'
import { localDashboardDay } from '../lib/dashboardDates'
import AssetPicker from './AssetPicker'
import LinkedAsset from './LinkedAsset'
import { BookOpen, Ellipsis, Loader2, Plus, Search, Star, X } from 'lucide-react'
import { useEffect, useRef, useState, Fragment, type FormEvent } from 'react'
import type { KnowledgeArticle } from '../api/types'
import { useApp } from '../context/useApp'
import { locale, tr, useLocale } from '../i18n'
import { renderMarkdown, renderMarkdownCompact } from '../lib/markdown'
import { useDialogFocus } from '../lib/useDialogFocus'
import { useWorkspaceRecord } from '../lib/workspaceHistory'
import MarkdownEditor from './MarkdownEditor'
import RecordIndex from './RecordIndex'
import ContextCommand, { ContextDelete } from './ui/ContextCommand'
import { contextItem } from './ui/contextItems'
import { useContextActions } from './ui/useContextActions'

const categorySuggestions = ['Operations', 'Network', 'Security', 'HR & Processes', 'Hardware', 'Software', 'Other']
const inputClass = 'w-full rounded-lg border border-edge-default bg-navy-700 px-3 py-2 text-sm text-ink-primary focus-visible:outline-2 focus-visible:outline-blue-400'
const buttonClass = 'rounded-lg border border-edge-default px-3 py-2 text-sm hover:bg-navy-700 disabled:opacity-50'
const primaryClass = 'inline-flex items-center gap-2 rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white hover:bg-blue-400 disabled:opacity-50'

type ArticleInput = Omit<KnowledgeArticle, 'id' | 'updatedAt'>

function ArticleDate({ value }: { value: string }) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return null
  return <span>{tr('Updated')} <time dateTime={value}>{date.toLocaleDateString(locale(), { dateStyle: 'medium' })}</time></span>
}

function ArticleTags({ tags }: { tags: string[] }) {
  return <ul className="flex flex-wrap gap-1.5" aria-label={tr('Tags')}>
    {tags.map((tag, index) => <li key={index} className="max-w-full break-words rounded-full border border-edge-subtle bg-navy-700 px-2 py-0.5 text-xs text-ink-muted">{tag}</li>)}
  </ul>
}

export function ArticleDialog({ seed, initialAssetId, article, startEditing, writable, close, save, remove, onEditing }: {
  seed?: { title: string; content: string; assetIds: string[] }
  initialAssetId?: string
  article?: KnowledgeArticle
  startEditing: boolean
  writable: boolean
  close: () => void
  save: (article: ArticleInput) => Promise<void>
  remove?: () => Promise<void>
  onEditing?: (editing: boolean) => void
}) {
  const { assets, canRead } = useApp()
  const initialIds = article?.assetIds ?? seed?.assetIds ?? (initialAssetId ? [initialAssetId] : [])
  const [assetIds, setAssetIds] = useState(initialIds)
  const linked = assets.filter(a => article?.assetIds?.includes(a.id) && canRead('assets', a.id))
  const dialog = useDialogFocus()
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>(startEditing ? 'edit' : 'view')
  const [settings, setSettings] = useState(() => articleSettings(article, !!seed))
  const [draft, setDraft] = useState(() => ({
    title: article?.title ?? seed?.title ?? '',
    category: article?.category ?? '',
    content: article?.content ?? seed?.content ?? '',
    tags: article?.tags.join(', ') ?? '',
  }))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const titleField = useRef<HTMLInputElement>(null)
  const editing = mode === 'edit' && writable
  const dirty = editing && (
    JSON.stringify(settings) !== JSON.stringify(articleSettings(article, !!seed)) ||
    assetIds.length !== initialIds.length || assetIds.some(id => !initialIds.includes(id)) ||
    draft.title !== (article?.title ?? '') ||
    draft.category !== (article?.category ?? '') ||
    draft.content !== (article?.content ?? '') ||
    draft.tags !== (article?.tags.join(', ') ?? '')
  )

  useEffect(() => {
    if (editing) titleField.current?.focus()
  }, [editing])

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const mayDiscard = () => !pending.current && (!dirty || window.confirm(tr('Discard unsaved article changes?')))
  const closeDialog = () => { if (mayDiscard()) close() }
  const cancelEdit = () => {
    if (!mayDiscard()) return
    if (!article) { close(); return }
    setSettings(articleSettings(article))
    setAssetIds(initialIds)
    setDraft({ title: article.title, category: article.category, content: article.content, tags: article.tags.join(', ') })
    setError('')
    setMode('view')
    onEditing?.(false)
  }

  const run = async (action: () => Promise<void>, failure: string) => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try { await action() }
    catch { setError(failure) }
    finally { pending.current = false; setBusy(false) }
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const { title, category, content } = draft
    const tags = draft.tags === article?.tags.join(', ') ? article.tags : draft.tags.split(',').map(tag => tag.trim()).filter(Boolean)
    if (!title.trim() || tags.length > 100 || tags.some(tag => tag.length > 100)) {
      setError(!title.trim() ? tr('Enter an article title.') : tr('Use up to 100 tags of up to 100 characters each.'))
      return
    }
    void run(async () => {
      await save({ title: title.trim(), category: category.trim(), content, tags, assetIds, settings, starred: article?.starred ?? false })
      if (article) {
        setMode('view')
        onEditing?.(false)
      }
    }, tr('Failed to save article'))
  }

  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm"
    onClick={event => { if (event.target === event.currentTarget) closeDialog() }}
    onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) closeDialog() }}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="knowledge-dialog-title" tabIndex={-1}
      className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-edge-default bg-navy-800 shadow-2xl">
      <header className="flex items-start gap-3 border-b border-edge-subtle p-4 sm:px-6">
        <div className="min-w-0 flex-1">
          <h2 id="knowledge-dialog-title" className="break-words text-lg font-semibold text-ink-primary">{article?.title ?? tr('New Article')}</h2>
          {article && <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-muted">
            {article.category && <span>{article.category}</span>}<ArticleDate value={article.updatedAt} />
          </div>}
        </div>
        <button type="button" disabled={busy} onClick={closeDialog} aria-label={tr('Close')} className={buttonClass}><X size={17} aria-hidden="true" /></button>
      </header>
      <div className="min-h-0 min-w-0 overflow-y-auto p-4 sm:p-6">
        {editing ? <form id="knowledge-article-form" className="space-y-4" onSubmit={submit} aria-busy={busy}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-ink-muted">
              <span>{tr('Title')}</span>
              <input ref={titleField} required disabled={busy} value={draft.title} maxLength={200} className={inputClass}
                onChange={event => setDraft({ ...draft, title: event.target.value })} />
            </label>
            <label className="space-y-1 text-xs text-ink-muted">
              <span>{tr('Category')}</span>
              <input disabled={busy} value={draft.category} maxLength={200} className={inputClass} list="knowledge-categories"
                onChange={event => setDraft({ ...draft, category: event.target.value })} />
              <datalist id="knowledge-categories">
                {categorySuggestions.map(category => <option key={category} value={category} label={tr(category)} />)}
              </datalist>
            </label>
          </div>
          <fieldset disabled={busy}>
            <ReviewEditor value={settings} change={setSettings} fixedDraft={!!seed || article?.state === 'draft' || article?.state === 'pending'} />
          </fieldset>
          <MarkdownEditor mentions recordId={article?.id} disabled={busy} value={draft.content} onChange={content => setDraft(previous => ({ ...previous, content }))} />
          <label className="block space-y-1 text-xs text-ink-muted">
            <span>{tr('Tags (comma-separated)')}</span>
            <input disabled={busy} value={draft.tags} maxLength={10099} className={inputClass}
              onChange={event => setDraft({ ...draft, tags: event.target.value })} />
          </label>
          <AssetPicker assetIds={assetIds} setAssetIds={setAssetIds} busy={busy} />
        </form> : article && <div className="space-y-4 break-words">
          <ReviewPanel article={article} writable={writable} busy={busy} run={run} />
          {linked.length > 0 && <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Linked Assets')}>
            {linked.map(asset => <LinkedAsset key={asset.id} asset={asset} />)}
          </div>}
          {article.content ? <div>{renderMarkdown(article.content)}</div> : !article.steps?.length && <p className="text-sm text-ink-muted">{tr('No article content.')}</p>}
          {!!article.steps?.length && <ProcedureSteps article={article} busy={busy} run={run} />}
          {article.tags.length > 0 && <ArticleTags tags={article.tags} />}
          <Discussion resource="knowledge" recordId={article.id}/>
        </div>}
      </div>
      {(writable || error) && <footer className="space-y-3 border-t border-edge-subtle p-4 sm:px-6">
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        {writable && <div className="flex flex-wrap items-center justify-end gap-2">
          {editing ? <Fragment key="edit">
            <button type="button" disabled={busy} className={buttonClass} onClick={cancelEdit}>{tr('Cancel')}</button>
            <button type="submit" form="knowledge-article-form" disabled={busy} className={primaryClass}>
              {busy ? tr('Saving…') : article ? tr('Save Changes') : tr('Create Article')}
            </button>
          </Fragment> : mode === 'delete' ? <>
            <p className="mr-auto text-sm">{tr('Delete “{{name}}”?', { name: article?.title })}</p>
            <button type="button" disabled={busy} className={buttonClass} onClick={() => { setError(''); setMode('view') }}>{tr('Cancel')}</button>
            <button type="button" disabled={busy} className="rounded-lg bg-red-600 px-4 py-2 text-sm text-white disabled:opacity-50"
              onClick={() => { if (remove) void run(remove, tr('Failed to delete article')) }}>{busy ? tr('Deleting…') : tr('Delete')}</button>
          </> : <>
            <button type="button" className={buttonClass + ' text-red-400'} onClick={() => setMode('delete')}>{tr('Delete')}</button>
            {article?.state !== 'retired' && <button type="button" disabled={busy} className={primaryClass} onClick={event => {
              setSettings(articleSettings(article))
              if (article) setDraft({ title: article.title, category: article.category, content: article.content, tags: article.tags.join(', ') })
              event.preventDefault()
              onEditing?.(true)
              setMode('edit')
            }}>{tr('Edit')}</button>}
          </>}
        </div>}
      </footer>}
    </div>
  </div>
}

export default function KnowledgeBase() {
  useLocale()
  const { knowledgeArticles, isLoading, addKnowledge, updateKnowledge, deleteKnowledge, toggleStarKnowledge, canWrite } = useApp()
  const { selectedId, openRecord, closeRecord, removeRecord } = useWorkspaceRecord()
  const menu = useContextActions()
  const [query, setQuery] = useState('')
  const [review, setReview] = useState('')
  const [category, setCategory] = useState('')
  const [starred, setStarred] = useState(false)
  const [sort, setSort] = useState('manual')
  const [creating, setCreating] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const lang = locale()
  const categories = [...new Set(knowledgeArticles.map(article => article.category).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right, lang))
  const term = query.trim().toLocaleLowerCase(lang)
  const today = localDashboardDay(new Date())
  const visible = knowledgeArticles.filter(article =>
    (!review || (review === 'due' ? reviewStatus(article, today) : review === 'procedure' ? article.steps?.length : (article.state ?? 'published') === review)) &&
    (!starred || article.starred) && (!category || category === article.category) &&
    [article.title, article.category, article.owner ?? '', article.content, ...article.tags].some(field => field.toLocaleLowerCase(lang).includes(term)))
  if (sort === 'title') visible.sort((left, right) => left.title.localeCompare(right.title, lang))
  if (sort === 'updated') visible.sort((left, right) => (Date.parse(right.updatedAt) || 0) - (Date.parse(left.updatedAt) || 0))

  const selected = knowledgeArticles.find(article => article.id === (editId ?? selectedId))
  const open = (id: string, edit = false) => { setEditId(edit ? id : null); openRecord(id) }
  const remove = async (id: string) => { await deleteKnowledge(id); removeRecord(id) }
  const createAllowed = canWrite('knowledge')

  return <section className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="workspace-title text-ink-primary">{tr('Knowledge Base')}</h1>
        <p className="mt-0.5 text-xs text-ink-muted">{knowledgeArticles.length} {tr('articles')}</p>
      </div>
      {createAllowed && <button type="button" className={primaryClass} onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" />{tr('New Article')}</button>}
    </header>
    <div className="grid gap-2 sm:flex sm:flex-wrap">
      <label className="relative min-w-0 flex-1 sm:min-w-48">
        <span className="sr-only">{tr('Search articles…')}</span>
        <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={tr('Search articles…')} className={inputClass + ' pl-9'} />
      </label>
      <select aria-label={tr('Category')} className={inputClass + ' sm:w-auto'} value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">{tr('All categories')}</option>
        {categories.map(value => <option key={value} value={value}>{value}</option>)}
      </select>
      <select aria-label={tr('Documentation reviews')} className={inputClass + ' sm:w-auto'} value={review} onChange={event => setReview(event.target.value)}>
        <option value="">{tr('All articles')}</option>
        <option value="due">{tr('Due and upcoming')}</option>
        <option value="procedure">{tr('Procedures')}</option>
        <option value="draft">{tr('Draft')}</option>
        <option value="pending">{tr('Awaiting approval')}</option>
        <option value="published">{tr('Published')}</option>
        <option value="retired">{tr('Retired')}</option>
      </select>
      <select aria-label={tr('Sort by')} className={inputClass + ' sm:w-auto'} value={sort} onChange={event => setSort(event.target.value)}>
        <option value="manual">{tr('Custom order')}</option>
        <option value="updated">{tr('Recently updated')}</option>
        <option value="title">{tr('Title')}</option>
      </select>
      <button type="button" className={buttonClass + ' inline-flex items-center justify-center gap-2'}
        aria-pressed={starred} onClick={() => setStarred(!starred)}>
        <Star size={15} aria-hidden="true" className={starred ? 'fill-yellow-400 text-yellow-400' : 'text-ink-muted'} />{tr('Starred')}
      </button>
    </div>
    {isLoading ? <div role="status" className="flex justify-center py-16 text-ink-muted">
      <Loader2 size={20} aria-hidden="true" className="animate-spin" /><span className="sr-only">{tr('Loading…')}</span>
    </div> : visible.length === 0 ? <div className="rounded-2xl border border-dashed border-edge-default p-12 text-center text-sm text-ink-muted">
      <BookOpen size={28} aria-hidden="true" className="mx-auto mb-3" />{tr('No articles found')}
    </div> : <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {visible.map(article => {
        const writable = canWrite('knowledge', article.id)
        const starLabel = tr(article.starred ? 'Unstar' : 'Star')
        const toggleStar = () => { void toggleStarKnowledge(article.id).catch(() => {}) }
        const deleteArticle = () => {
          if (window.confirm(tr('Delete “{{name}}”?', { name: article.title }))) void remove(article.id).catch(() => {})
        }
        const resource = { resource: 'knowledge', id: article.id, name: article.title }
        return <li key={article.id} {...contextItem(resource.resource, resource.id, resource.name)}
          tabIndex={-1} className="relative min-w-0 overflow-hidden rounded-2xl border border-edge-subtle border-t-4 border-t-blue-400/40 bg-navy-800 p-4 hover:border-blue-500/40">
          <h2 className="mb-2 flex items-center gap-2 pr-8 text-sm font-semibold text-ink-primary">
            {article.starred && <Star size={13} aria-label={tr('Starred')} className="shrink-0 fill-yellow-400 text-yellow-400" />}
            <button type="button" onClick={() => open(article.id)} aria-haspopup="dialog" data-context-action={tr('Open details')}
              className="line-clamp-2 min-w-0 break-words text-left after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-blue-400">
              <CommentCount resource="knowledge" recordId={article.id} /><RecordIndex index={article.sortIndex} />{article.title}
            </button>
          </h2>
          {article.category && <p className="mb-3 inline-block max-w-full truncate rounded-md border border-blue-500/20 bg-blue-500/10 px-2 py-0.5 text-xs text-ink-secondary">{article.category}</p>}
          <div className="mb-3 min-h-10 space-y-1 overflow-hidden">
            {article.content.trim() ? renderMarkdownCompact(article.content, 3) : <p className="text-xs text-ink-muted">{tr('No article content.')}</p>}
          </div>
          <div className="space-y-2 text-xs text-ink-muted">
            {article.tags.length > 0 && <ArticleTags tags={article.tags.slice(0, 5)} />}
            <ReviewLabel article={article} />
            <ArticleDate value={article.updatedAt} />
          </div>
          <button type="button" className="absolute right-2 top-2 rounded-lg p-2 text-ink-muted hover:bg-navy-700"
            aria-label={tr('Article actions')} aria-haspopup="menu" onClick={event => menu(event, [
              { label: tr('Open details'), run: () => open(article.id) },
              ...(writable ? [
                ...(article.state === 'retired' ? [] : [{ label: tr('Edit'), run: () => open(article.id, true) }]),
                { label: starLabel, run: toggleStar },
                { label: tr('Delete'), run: deleteArticle, danger: true },
              ] : []),
            ], [resource])}>
            <Ellipsis size={17} aria-hidden="true" />
          </button>
          {writable && <>
            {article.state !== 'retired' && <ContextCommand label={tr('Edit')} run={() => open(article.id, true)} />}
            <ContextCommand label={starLabel} run={toggleStar} />
            <ContextDelete name={article.title} run={() => remove(article.id)} />
          </>}
        </li>
      })}
    </ul>}
    {creating && createAllowed ? <ArticleDialog key="new" startEditing writable close={() => setCreating(false)}
      save={async data => { await addKnowledge(data); setCreating(false) }} />
      : selected && <ArticleDialog key={selected.id} article={selected} startEditing={editId === selected.id}
        writable={canWrite('knowledge', selected.id)} close={() => { setEditId(null); if (selectedId === selected.id) closeRecord() }}
        onEditing={editing => setEditId(editing ? selected.id : null)}
        save={data => updateKnowledge({ ...selected, ...data })} remove={() => remove(selected.id)} />}
  </section>
}
