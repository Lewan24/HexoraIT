import DashboardGrid from './DashboardGrid'
import { reviewQueue } from '../lib/articleReviews'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Activity, ArrowDown, ArrowRight, ArrowUp, CalendarClock, CalendarDays, CheckSquare,
  ChevronRight, CircleAlert, ClipboardList, CreditCard, FileSignature, GripVertical, History,
  ListPlus, Loader2, Plus, Server, Settings2, ShieldAlert, ShieldCheck, Star, Target, type LucideIcon,
} from 'lucide-react'
import type { NavigateWorkspace, View } from '../App'
import { operationsApi, type OperationPreview } from '../api/operations'
import { organizationAuditsApi, type OrganizationAudit } from '../api/organizationAudits'
import { dashboardApi, organizationActivityApi, type OrganizationActivityItem } from '../api/resources'
import type { OrgMembership } from '../api/types'
import { useApp } from '../context/useApp'
import { locale, tr, useLocale } from '../i18n'
import { dashboardDay, deadlineWindow, formatDashboardDay, localDashboardDay } from '../lib/dashboardDates'
import { dashboardSections, moveDashboardSection, normalizeDashboardLayout, type DashboardSection as Section } from '../lib/dashboardLayout'
import { MODULE_ID } from '../lib/permissions'
import { useDashboardDrag } from '../lib/useDashboardDrag'
import { contextItem } from './ui/contextItems'

const sectionTitles: Record<Section, string> = {
  reviews: 'Documentation reviews',
  statistics: 'Statistics',
  incidents: 'Active incidents',
  tasks: 'Tasks',
  deadlines: 'Upcoming deadlines',
  activity: 'Recent changes',
  audits: 'Audits to work on',
  operations: 'Recent IT operations and changes',
  plans: 'Active plans',
  contacts: 'Favorite contacts',
}
const defaultLayout = normalizeDashboardLayout()
const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 }
const actionClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors'
const secondaryAction = actionClass + ' border border-edge-default bg-navy-800 text-ink-secondary hover:bg-navy-700 hover:text-ink-primary'
const tones = {
  red: 'bg-red-500/10 text-red-400',
  blue: 'bg-blue-500/10 text-blue-400',
  amber: 'bg-orange-500/10 text-orange-400',
  neutral: 'bg-navy-700 text-ink-secondary',
}
type Tone = keyof typeof tones

function IconTile({ icon: Icon, tone }: { icon: LucideIcon; tone: Tone }) {
  return <span className={'grid size-9 shrink-0 place-items-center rounded-lg ' + tones[tone]}><Icon size={17} aria-hidden="true" /></span>
}

function Metric({ label, value, detail, icon, tone }: { label: string; value: number; detail: string; icon: LucideIcon; tone: Tone }) {
  return (
    <div className="min-w-0 p-3 sm:p-5">
      <dt className="flex items-start justify-between gap-2">
        <span className="min-h-8 wrap-anywhere text-xs font-medium leading-tight text-ink-secondary sm:pt-1 sm:text-sm">{label}</span>
        <span className="hidden sm:block"><IconTile icon={icon} tone={tone} /></span>
      </dt>
      <dd className="mt-1 text-2xl font-semibold leading-none tracking-tight text-ink-primary tabular-nums sm:-mt-0.5 sm:text-3xl">{value}</dd>
      <dd className="mt-1.5 text-[11px] leading-snug text-ink-muted wrap-anywhere sm:mt-2 sm:text-xs sm:leading-relaxed">{detail}</dd>
    </div>
  )
}

function Panel({ id, title, icon, tone, action, reorder, children }: {
  id: Section; title: string; icon: LucideIcon; tone: Tone; action?: ReactNode; reorder: ReactNode; children: ReactNode
}) {
  return (
    <section aria-labelledby={'dashboard-' + id} className="min-w-0 rounded-2xl border border-edge-subtle bg-navy-800">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          {reorder}
          <IconTile icon={icon} tone={tone} />
          <h2 id={'dashboard-' + id} className="text-[15px] font-semibold text-ink-primary">{title}</h2>
        </div>
        {action}
      </header>
      <div className="border-t border-edge-subtle">{children}</div>
    </section>
  )
}

function PanelLink({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-ink-secondary hover:bg-navy-700 hover:text-ink-primary">
    {label}<ArrowRight size={14} aria-hidden="true" />
  </button>
}

function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={'shrink-0 rounded-md px-2 py-1 text-xs font-medium tabular-nums ' + tones[tone]}>{children}</span>
}

interface RowProps {
  title: string
  description: ReactNode
  marker?: ReactNode
  trailing?: ReactNode
  open?: () => void
  item?: { resource: string; id: string }
}

function Row({ title, description, marker, trailing, open, item }: RowProps) {
  const content = <>
    {marker}
    <span className="min-w-0 flex-1">
      <span className="block wrap-anywhere text-sm font-medium leading-snug text-ink-primary">{title}</span>
      <span className="mt-1 block wrap-anywhere text-xs leading-relaxed text-ink-muted">{description}</span>
    </span>
    {trailing}
    {open && <ChevronRight size={15} aria-hidden="true" className="hidden shrink-0 text-ink-muted sm:block" />}
  </>
  const row = 'flex w-full items-center gap-2.5 px-4 py-3 text-left sm:gap-3 sm:px-5'
  return <li>{open
    ? <button type="button" {...(item ? contextItem(item.resource, item.id, title, { open: tr('Open details') }) : {})} onClick={open} className={row + ' transition-colors hover:bg-navy-700/60 focus-visible:-outline-offset-2'}>{content}</button>
    : <div className={row}>{content}</div>}
  </li>
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-4 py-6 text-sm text-ink-muted sm:px-5">{children}</p>
}

interface RecentRecord {
  id: string
  view: 'asset-detail' | 'knowledge' | 'tasks'
  title: string
  date: string
  label: string
}

const activityModules: Record<string, string> = {
  Asset: 'assets',
  PasswordEntry: 'passwords',
  Subnet: 'networks',
  IPEntry: 'networks',
  License: 'licenses',
  Contact: 'contacts',
  Contract: 'contracts',
  Plan: 'plans',
  Incident: 'incidents',
  KnowledgeArticle: 'knowledge',
  WorkTask: 'tasks',
  Project: 'projects',
  Group: 'groups',
  WarrantyItem: 'warranty',
  FileFolder: 'files',
  StoredFile: 'files',
  DiagramNode: 'diagram',
  DiagramEdge: 'diagram',
  OperationRecord: 'operations',
  OperationTemplateVersion: 'operations',
  OperationTemplateSetting: 'operations',
  OperationPolicy: 'operations',
  OperationResourceLink: 'operations',
}

function RecentActivity({ orgId, showHistory, fallback, limit, navigate, reorder }: {
  orgId: string; showHistory: boolean; fallback: RecentRecord[]; limit: number; navigate: NavigateWorkspace; reorder: ReactNode
}) {
  const { hiddenModules } = useApp()
  const [history, setHistory] = useState<OrganizationActivityItem[] | 'error'>()
  const language = locale()
  const dateTime = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' })
  const formatTime = (date: string) => Number.isFinite(Date.parse(date)) ? dateTime.format(new Date(date)) : ''

  useEffect(() => {
    if (!showHistory) return
    let active = true
    organizationActivityApi.getPage(orgId, 1).then(result => {
      if (active) setHistory(result.items)
    }).catch(() => { if (active) setHistory('error') })
    return () => { active = false }
  }, [orgId, showHistory])

  const entries = showHistory && Array.isArray(history)
    ? history.filter(item => !hiddenModules.includes(activityModules[item.resource] ?? '')).slice(0, limit)
    : []
  return (
    <Panel reorder={reorder} id="activity" title={tr(sectionTitles.activity)} icon={History} tone="neutral"
      action={showHistory && <PanelLink label={tr('Activity history')} onClick={() => navigate('settings', undefined, { section: 'activity' })} />}>
      {showHistory && history === undefined ? (
        <div role="status" aria-label={tr('loading...')} className="flex justify-center p-6 text-ink-muted"><Loader2 size={18} className="animate-spin" aria-hidden="true" /></div>
      ) : (
        <>
          {showHistory && history === 'error' && <p role="status" className="px-4 pt-3 text-xs text-ink-muted sm:px-5">{tr('Could not load activity history.')}</p>}
          {entries.length > 0 ? (
            <ul className="divide-y divide-edge-subtle">
              {entries.map(item => (
                <Row key={item.id} title={item.resourceName || tr('org-activity-resource-' + item.resource)}
                  marker={<Activity size={15} className="shrink-0 text-ink-muted" aria-hidden="true" />}
                  description={<>{tr('org-activity-action-' + item.action)}{item.actorName && ' · ' + item.actorName}
                    <br /><time dateTime={item.occurredAt}>{formatTime(item.occurredAt)}</time></>} />
              ))}
            </ul>
          ) : fallback.length > 0 ? (
            <ul className="divide-y divide-edge-subtle">
              {fallback.map(item => <Row key={item.view + item.id} title={item.title}
                marker={<Activity size={15} className="shrink-0 text-ink-muted" aria-hidden="true" />}
                description={<>{tr(item.label)}<br /><time dateTime={item.date}>{formatTime(item.date)}</time></>}
                open={() => navigate(item.view, item.id)} />)}
            </ul>
          ) : <Empty>{tr('No recent changes to show.')}</Empty>}
        </>
      )}
    </Panel>
  )
}

function useRecordPreview<T>(orgId: string, load: (orgId: string) => Promise<{ items: T[] }>) {
  const [result, setResult] = useState<T[] | 'error'>()
  useEffect(() => {
    let active = true
    load(orgId).then(page => {
      if (active) setResult(page.items)
    }).catch(() => { if (active) setResult('error') })
    return () => { active = false }
  }, [orgId, load])
  return result
}

function PreviewRows<T>({ result, empty, render }: {
  result: T[] | 'error' | undefined; empty: string; render: (item: T) => ReactNode
}) {
  if (result === undefined) return <p role="status" className="px-5 py-5 text-sm text-ink-muted">{tr('loading...')}</p>
  if (result === 'error') return <p role="status" className="px-5 py-5 text-sm text-ink-muted">{tr('Unable to load records.')}</p>
  return result.length ? <ul className="divide-y divide-edge-subtle">{result.map(render)}</ul> : <Empty>{empty}</Empty>
}

function AuditPreview({ orgId, limit, navigate, reorder }: { orgId: string; limit: number; navigate: NavigateWorkspace; reorder: ReactNode }) {
  const result = useRecordPreview<OrganizationAudit>(orgId, organizationAuditsApi.actionable)
  const { canRead } = useApp()
  return <Panel reorder={reorder} id="audits" title={tr(sectionTitles.audits)} icon={ClipboardList} tone="blue"
    action={<PanelLink label={tr('Audit workspaces')} onClick={() => navigate('audits')} />}>
    <PreviewRows result={Array.isArray(result) ? result.filter(item => canRead('audit-history', item.id)).slice(0, limit) : result}
      empty={tr('No planned or ongoing audits.')} render={item => {
        const day = dashboardDay(item.auditDate)
        const ongoing = item.status === 'in-progress'
        return <Row key={item.id} title={item.title}
          description={[item.number, item.auditedOrganization, day !== undefined && formatDashboardDay(day, locale())].filter(Boolean).join(' · ') || tr(ongoing ? 'Audit in progress' : 'Audit planned')}
          trailing={<Badge tone={ongoing ? 'blue' : 'neutral'}>{tr(ongoing ? 'In Progress' : 'Planned')}</Badge>}
          open={() => navigate('audits', item.id)} />
      }} />
  </Panel>
}

function OperationsPreview({ orgId, limit, navigate, reorder }: { orgId: string; limit: number; navigate: NavigateWorkspace; reorder: ReactNode }) {
  const result = useRecordPreview<OperationPreview>(orgId, operationsApi.recent)
  const { canRead } = useApp()
  const date = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' })
  return <Panel reorder={reorder} id="operations" title={tr(sectionTitles.operations)} icon={Activity} tone="blue"
    action={<PanelLink label={tr('View register')} onClick={() => navigate('operations')} />}>
    <PreviewRows result={Array.isArray(result) ? result.filter(item => canRead('operations', item.id)).slice(0, limit) : result}
      empty={tr('No recent IT operations or changes.')} render={item => {
        const modified = Date.parse(item.modifiedAt)
        return <Row key={item.id} title={item.title}
          description={[item.number, item.changeType && tr(item.changeType), Number.isFinite(modified) && date.format(modified)].filter(Boolean).join(' · ')}
          trailing={<Badge tone="neutral">{tr(item.status)}</Badge>} open={() => navigate('operations', item.id)} />
      }} />
  </Panel>
}

export default function Dashboard({ navigate }: { navigate: NavigateWorkspace }) {
  const { currentOrg } = useApp()
  return currentOrg ? <OrganizationDashboard key={currentOrg.id} organization={currentOrg} navigate={navigate} /> : null
}

function OrganizationDashboard({ organization, navigate }: { organization: OrgMembership; navigate: NavigateWorkspace }) {
  useLocale()
  const { access, assets, failedResources, isLoading, canRead, canWrite, contacts, contracts, incidents, knowledgeArticles, licenses, plans, projects, tasks, toast, warrantyItems } = useApp()
  const [now, setNow] = useState(() => new Date())
  const [layout, setLayout] = useState<ReturnType<typeof normalizeDashboardLayout>>()
  const [layoutError, setLayoutError] = useState(false)
  const [layoutRequest, setLayoutRequest] = useState(0)
  const [preferencesOpen, setPreferencesOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const savingLayout = useRef(false)
  const [announcement, setAnnouncement] = useState('')
  const [taskStatus, setTaskStatus] = useState<'todo' | 'in-progress'>()
  const [additionalDeadlines, setAdditionalDeadlines] = useState(0)
  const orgId = organization.id
  const { sectionOrder, hiddenSections, maxItems } = layout ?? defaultLayout
  const deadlineLimit = maxItems + additionalDeadlines

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let active = true
    dashboardApi.get(orgId).then(saved => {
      if (active) setLayout(normalizeDashboardLayout(saved))
    }).catch(() => { if (active) setLayoutError(true) })
    return () => { active = false }
  }, [orgId, layoutRequest])

  const language = locale()
  const relativeDate = new Intl.RelativeTimeFormat(language, { style: 'short' })
  const today = localDashboardDay(now)
  const visible = (id: Section) => !hiddenSections.includes(id)
  const canSeeIncidents = canRead('incidents')
  const canSeeTasks = canRead('tasks')
  const canSeeDeadlines = ['licenses', 'warranty', 'contracts', 'plans', 'tasks'].some(resource => canRead(resource))
  const showHistory = !!access?.canManageRoles && canRead('settings')
  const canSeeActivity = showHistory || ['assets', 'knowledge', 'tasks'].some(resource => canRead(resource))
  const allowed: Record<Section, boolean> = {
    reviews: canRead('knowledge'),
    statistics: canSeeIncidents || canSeeTasks || canSeeDeadlines,
    incidents: canSeeIncidents,
    tasks: canSeeTasks,
    deadlines: canSeeDeadlines,
    activity: canSeeActivity,
    audits: canRead('audit-history', MODULE_ID),
    operations: canRead('operations'),
    plans: canRead('plans'),
    contacts: canRead('contacts'),
  }
  const visibleOrder = sectionOrder.filter(id => allowed[id] && visible(id))

  async function saveLayout(next: typeof defaultLayout, moved?: Section) {
    if (!layout || savingLayout.current) return
    savingLayout.current = true
    setSaving(true)
    setLayout(next)
    try {
      await dashboardApi.save(orgId, next)
      if (moved) setAnnouncement(tr('Moved {{section}} to position {{position}}', {
        section: tr(sectionTitles[moved]), position: next.sectionOrder.filter(id => allowed[id] && !next.hiddenSections.includes(id)).indexOf(moved) + 1,
      }))
    } catch {
      setLayout(layout)
      toast(tr('Failed to save dashboard layout'), 'error')
    } finally {
      savingLayout.current = false
      setSaving(false)
    }
  }

  function toggleSection(section: Section) {
    const next = hiddenSections.includes(section) ? hiddenSections.filter(id => id !== section) : [...hiddenSections, section]
    void saveLayout({ sectionOrder, hiddenSections: next, maxItems })
  }

  function moveTile(from: Section, to: Section) {
    const next = moveDashboardSection(sectionOrder, from, to)
    if (next !== sectionOrder) void saveLayout({ sectionOrder: next, hiddenSections, maxItems }, from)
  }

  const { drag, bindings, cancel } = useDashboardDrag(moveTile, visibleOrder)
  const preview = drag?.to ? moveDashboardSection(visibleOrder, drag.from, drag.to) : visibleOrder
  const movableOrder = preview.filter(id => id !== 'statistics')

  const activeIncidents = incidents
    .filter(item => (item.status === 'open' || item.status === 'investigating') && canRead('incidents', item.id))
    .sort((a, b) => priorityOrder[a.severity] - priorityOrder[b.severity] || Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
  const investigating = activeIncidents.filter(item => item.status === 'investigating').length
  const openTasks = tasks.filter(task => task.status !== 'done' && canRead('tasks', task.id))
  const inProgress = openTasks.filter(task => task.status === 'in-progress').length
  const activePlans = plans
    .filter(plan => (plan.status === 'planned' || plan.status === 'in-progress') && canRead('plans', plan.id))
    .sort((a, b) => Number(b.status === 'in-progress') - Number(a.status === 'in-progress') ||
      (dashboardDay(a.targetDate) ?? Infinity) - (dashboardDay(b.targetDate) ?? Infinity) ||
      priorityOrder[a.priority] - priorityOrder[b.priority])
  const favoriteContacts = contacts.filter(contact => contact.starred && canRead('contacts', contact.id))
  const currentStatus = taskStatus ?? (inProgress > 0 ? 'in-progress' : 'todo')
  const listedTasks = openTasks.filter(task => task.status === currentStatus).sort((a, b) =>
    (dashboardDay(a.dueDate) ?? Infinity) - (dashboardDay(b.dueDate) ?? Infinity) ||
    priorityOrder[a.priority] - priorityOrder[b.priority] || Date.parse(b.createdAt) - Date.parse(a.createdAt))

  type DeadlineView = 'licenses' | 'warranty' | 'contracts' | 'plans' | 'tasks'
  type Deadline = { overdue?: boolean; event?: string; id: string; view: DeadlineView; title: string; date: string }
  const deadlineSources: Deadline[] = [
    ...licenses.filter(item => item.status !== 'inactive').map(item => ({ id: item.id, view: 'licenses' as const, title: item.name, date: item.expiryDate })),
    ...warrantyItems.map(item => ({ id: item.id, view: 'warranty' as const, title: item.name, date: item.warrantyEndDate })),
    ...contracts.filter(item => item.status !== 'draft').flatMap(item => {
      const base = { id: item.id, view: 'contracts' as const, overdue: !!item.service }
      if (!item.service) return [{ ...base, title: item.name, date: item.endDate }]
      return [['Cancellation deadline', item.service.noticeDate], ['Renewal date', item.service.renewalDate], ['Expiry', item.service.scheduled ? null : item.endDate]]
        .flatMap(([event, date]) => event && date ? [{ ...base, title: item.name, date, event }] : [])
    }),
    ...activePlans.map(item => ({ id: item.id, view: 'plans' as const, title: item.title, date: item.targetDate })),
    ...openTasks.map(item => ({ id: item.id, view: 'tasks' as const, title: item.title, date: item.dueDate })),
  ]
  const deadlines = deadlineSources.flatMap(item => {
    if (!canRead(item.view, item.id)) return []
    const day = dashboardDay(item.date)
    return day !== undefined && (item.overdue || day >= today) && day <= today + deadlineWindow ? [{ ...item, day }] : []
  }).sort((a, b) => a.day - b.day || a.title.localeCompare(b.title, language))
  const deadlineTypes: Record<DeadlineView, { label: string; icon: LucideIcon }> = {
    licenses: { label: 'org-activity-resource-License', icon: CreditCard },
    warranty: { label: 'org-activity-resource-WarrantyItem', icon: ShieldCheck },
    contracts: { label: 'org-activity-resource-Contract', icon: FileSignature },
    plans: { label: 'org-activity-resource-Plan', icon: Target },
    tasks: { label: 'org-activity-resource-WorkTask', icon: CheckSquare },
  }

  const recent: RecentRecord[] = [
    ...assets.filter(item => canRead('assets', item.id)).map(item => ({ id: item.id, view: 'asset-detail' as const, title: item.name, date: item.updatedAt, label: 'Asset updated' })),
    ...knowledgeArticles.filter(item => canRead('knowledge', item.id)).map(item => ({ id: item.id, view: 'knowledge' as const, title: item.title, date: item.updatedAt, label: 'Document updated' })),
    ...tasks.filter(item => canRead('tasks', item.id)).map(item => ({ id: item.id, view: 'tasks' as const, title: item.title, date: item.createdAt, label: 'Task created' })),
  ]
  const fallback = recent.filter(item => Number.isFinite(Date.parse(item.date)) && dashboardDay(item.date) !== undefined)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, maxItems)
  const actions: { view: View; label: string; icon: LucideIcon }[] = [
    { view: 'incidents', label: 'Log Incident', icon: Plus },
    { view: 'tasks', label: 'Add Task', icon: ListPlus },
    { view: 'assets', label: 'Add Asset', icon: Server },
  ]
  const writableActions = actions.filter(action => canWrite(action.view))
  const hasSections = dashboardSections.some(id => allowed[id])

  function renderTile(id: Exclude<Section, 'statistics'>, title: string, reorder: ReactNode) {
    switch (id) {
      case 'reviews': {
        const queue = reviewQueue(knowledgeArticles.filter(a => canRead('knowledge', a.id)), today, deadlineWindow)
        return <Panel reorder={reorder} id="reviews" title={title} icon={CalendarClock} tone="amber"
          action={<PanelLink label={tr('Knowledge Base')} onClick={() => navigate('knowledge')} />}>
          {isLoading ? <Empty>{tr('Loading…')}</Empty> : failedResources?.includes('knowledge') ? <Empty>{tr('Failed to load organization data')}</Empty> : !queue.length ? <Empty>{tr('No reviews due in the next 30 days.')}</Empty> : <>
            <p className="mb-2 text-xs text-ink-muted">{tr('Due or pending')}: {queue.filter(r => r.rank < 4).length} · {tr('Next 30 days')}: {queue.filter(r => r.rank === 4).length}</p>
            <ul className="divide-y divide-edge-subtle">{queue.slice(0, maxItems).map(({ article, status, rank }) => {
              const day = dashboardDay(article.nextReview ?? '')
              return <Row key={article.id} title={article.title} description={[article.owner, day != null && formatDashboardDay(day, language)].filter(Boolean).join(' · ')}
                marker={<CalendarClock size={16} aria-hidden="true" />} trailing={<Badge tone={rank < 2 ? 'red' : rank < 4 ? 'amber' : 'blue'}>{tr(status)}</Badge>}
                item={{ resource: 'knowledge', id: article.id }} open={() => navigate('knowledge', article.id)} />
            })}</ul>
          </>}
        </Panel>
      }
      case 'incidents':
        return (
          <Panel reorder={reorder} id="incidents" title={title} icon={ShieldAlert} tone="red"
            action={<PanelLink label={tr('Incident Log')} onClick={() => navigate('incidents')} />}>
            {activeIncidents.length === 0 ? <Empty>{tr('No active incidents.')}</Empty> : <ul className="divide-y divide-edge-subtle">
              {activeIncidents.slice(0, maxItems).map(item => {
                const day = dashboardDay(item.occurredAt)
                return <Row key={item.id} title={item.title}
                  description={<>{tr(item.status === 'investigating' ? 'Investigating' : 'Open')}{day !== undefined && ' · ' + formatDashboardDay(day, language)}</>}
                  marker={<CircleAlert size={16} aria-hidden="true" className={'shrink-0 ' + (item.severity === 'critical' || item.severity === 'high' ? 'text-red-400' : 'text-ink-muted')} />}
                  trailing={<Badge tone={item.severity === 'critical' || item.severity === 'high' ? 'red' : item.severity === 'medium' ? 'amber' : 'neutral'}>{tr(item.severity)}</Badge>}
                  item={{ resource: 'incidents', id: item.id }} open={() => navigate('incidents', item.id)} />
              })}
            </ul>}
          </Panel>
        )
      case 'tasks':
        return (
          <Panel reorder={reorder} id="tasks" title={title} icon={CheckSquare} tone="blue"
            action={<PanelLink label={tr('Open task board')} onClick={() => navigate('tasks')} />}>
            <div role="group" aria-label={tr('Task status')} className="flex flex-wrap gap-1 border-b border-edge-subtle px-4 py-2 sm:px-5">
              {(['in-progress', 'todo'] as const).map(status => (
                <button key={status} type="button" aria-pressed={status === currentStatus} onClick={() => setTaskStatus(status)}
                  className={'min-h-9 rounded-lg px-2.5 text-xs font-medium transition-colors ' + (status === currentStatus ? tones.blue : 'text-ink-secondary hover:bg-navy-700')}>
                  {tr(status === 'todo' ? 'Planned' : 'In Progress')}
                  <span className="ml-1.5 tabular-nums opacity-80">{status === 'todo' ? openTasks.length - inProgress : inProgress}</span>
                </button>
              ))}
            </div>
            {listedTasks.length === 0 ? <Empty>{tr(currentStatus === 'todo' ? 'No planned tasks.' : 'No tasks in progress.')}</Empty> :
              <ul className="divide-y divide-edge-subtle">
                {listedTasks.slice(0, maxItems).map(task => {
                  const day = dashboardDay(task.dueDate)
                  const project = projects.find(item => item.id === task.projectId && canRead('projects', item.id))
                  const due = day === undefined ? tr('No due date') : formatDashboardDay(day, language)
                  return <Row key={task.id} title={task.title}
                    marker={<CheckSquare size={16} className="shrink-0 text-blue-400" aria-hidden="true" />}
                    description={[project?.name, task.assignee, due].filter(Boolean).join(' · ')}
                    trailing={day !== undefined && day <= today
                      ? <Badge tone={day < today ? 'red' : 'amber'}>{tr(day < today ? 'Overdue' : 'Today')}</Badge>
                      : <Badge tone={task.priority === 'high' ? 'amber' : 'neutral'}>{tr(task.priority)}</Badge>}
                    item={{ resource: 'tasks', id: task.id }} open={() => navigate('tasks', task.id)} />
                })}
              </ul>}
          </Panel>
        )
      case 'deadlines':
        return (
          <Panel reorder={reorder} id="deadlines" title={title} icon={CalendarClock} tone="amber">
            {deadlines.length === 0 ? <Empty>{tr('No upcoming deadlines.')}</Empty> : <>
              <ul className="divide-y divide-edge-subtle">
                {deadlines.slice(0, deadlineLimit).map(item => {
                  const { icon: Icon, label } = deadlineTypes[item.view]
                  const remaining = item.day - today
                  return <Row key={item.view + item.id + (item.event ?? '')} title={item.title}
                    marker={<Icon size={16} className="shrink-0 text-ink-muted" aria-hidden="true" />}
                    description={<>{tr(item.event ?? label)} · <time dateTime={item.date.slice(0, 10)}>{formatDashboardDay(item.day, language)}</time></>}
                    trailing={<Badge tone={remaining <= 7 ? 'amber' : 'neutral'}>{remaining === 0 ? tr('Today') : relativeDate.format(remaining, 'day')}</Badge>}
                    item={{ resource: item.view, id: item.id }} open={() => navigate(item.view, item.id)} />
                })}
              </ul>
              {deadlines.length > maxItems && <div className="flex justify-end border-t border-edge-subtle px-3 py-1.5">
                <PanelLink label={tr(deadlineLimit < deadlines.length ? 'Show more deadlines' : 'Show fewer deadlines')}
                  onClick={() => setAdditionalDeadlines(count => deadlineLimit < deadlines.length ? count + maxItems : 0)} />
              </div>}
            </>}
          </Panel>
        )
      case 'audits':
        return (
          <AuditPreview reorder={reorder} orgId={orgId} limit={maxItems} navigate={navigate} />
        )
      case 'operations':
        return (
          <OperationsPreview reorder={reorder} orgId={orgId} limit={maxItems} navigate={navigate} />
        )
      case 'plans':
        return (
          <Panel reorder={reorder} id="plans" title={title} icon={Target} tone="blue"
            action={<PanelLink label={tr('Plans')} onClick={() => navigate('plans')} />}>
            {activePlans.length === 0 ? <Empty>{tr('No active plans.')}</Empty> : <ul className="divide-y divide-edge-subtle">
              {activePlans.slice(0, maxItems).map(plan => {
                const day = dashboardDay(plan.targetDate)
                return <Row key={plan.id} title={plan.title}
                  description={day === undefined ? tr('No due date') : formatDashboardDay(day, language)}
                  trailing={<Badge tone={plan.status === 'in-progress' ? 'blue' : 'neutral'}>{tr(plan.status === 'in-progress' ? 'In Progress' : 'Planned')}</Badge>}
                  item={{ resource: 'plans', id: plan.id }} open={() => navigate('plans', plan.id)} />
              })}
            </ul>}
          </Panel>
        )
      case 'activity':
        return (
          <RecentActivity reorder={reorder} orgId={orgId} showHistory={showHistory} fallback={fallback} limit={maxItems} navigate={navigate} />
        )
      case 'contacts':
        return (
          <Panel reorder={reorder} id="contacts" title={title} icon={Star} tone="neutral"
            action={<PanelLink label={tr('Contacts')} onClick={() => navigate('contacts')} />}>
            {favoriteContacts.length === 0 ? <Empty>{tr('No favorite contacts.')}</Empty> : <ul className="divide-y divide-edge-subtle">
              {favoriteContacts.slice(0, maxItems).map(contact => <Row key={contact.id} title={contact.name}
                description={[contact.company, contact.role].filter(Boolean).join(' · ') || contact.email || contact.phone}
                item={{ resource: 'contacts', id: contact.id }} open={() => navigate('contacts', contact.id)} />)}
            </ul>}
          </Panel>
        )
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink-secondary wrap-anywhere">{organization.name}</p>
          <h1 className="mt-1 text-3xl font-semibold leading-tight tracking-tight text-ink-primary sm:text-4xl">{tr('Dashboard')}</h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
            <CalendarDays size={15} aria-hidden="true" />
            {now.toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {writableActions.map(({ view, label, icon: Icon }, index) => (
            <button type="button" key={view} onClick={() => navigate(view, undefined, { create: true })}
              className={index === 0 ? actionClass + ' bg-blue-500 text-white hover:bg-blue-600' : secondaryAction}>
              <Icon size={16} aria-hidden="true" />{tr(label)}
            </button>
          ))}
          {hasSections && <button type="button" aria-label={tr(preferencesOpen ? 'Done' : 'Customize dashboard')} aria-expanded={preferencesOpen}
            aria-controls={preferencesOpen ? 'dashboard-preferences' : undefined} onClick={() => { cancel(); setPreferencesOpen(open => !open) }} className={secondaryAction}>
            <Settings2 size={16} aria-hidden="true" />{tr(preferencesOpen ? 'Done' : 'Customize dashboard')}
          </button>}
        </div>
      </header>

      {preferencesOpen && <section id="dashboard-preferences" className="rounded-2xl border border-edge-subtle bg-navy-800 p-4 sm:p-5" aria-labelledby="dashboard-preferences-title">
        <h2 id="dashboard-preferences-title" className="text-sm font-semibold text-ink-primary">{tr('Customize dashboard')}</h2>
        <p className="mt-1 text-xs text-ink-muted">{tr('Drag the tile handles or use the arrow buttons to change the order.')}</p>
        {layoutError ? <p role="status" className="mt-2 text-sm text-ink-secondary">
          {tr('Failed to load dashboard layout')}{' '}
          <PanelLink label={tr('Retry')} onClick={() => { setLayoutError(false); setLayoutRequest(value => value + 1) }} />
        </p> : <fieldset disabled={!layout || saving} className="mt-3">
          <legend className="sr-only">{tr('Visible dashboard sections')}</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {sectionOrder.filter(id => allowed[id]).map(id => <label key={id} className="flex min-h-9 items-center gap-2 text-sm text-ink-secondary">
              <input type="checkbox" checked={visible(id)} onChange={() => toggleSection(id)} className="accent-blue-500" />
              {tr(sectionTitles[id])}
            </label>)}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-edge-subtle pt-2">
            <label className="flex items-center gap-2 text-xs text-ink-secondary">{tr('Items per card')}
              <select value={maxItems} className="rounded-lg border border-edge-default bg-navy-900 px-2 text-sm text-ink-primary"
                onChange={event => { setAdditionalDeadlines(0); void saveLayout({ sectionOrder, hiddenSections, maxItems: Number(event.target.value) }) }}>
                {[...new Set([3, 4, 5, 8, 10, maxItems])].sort((a, b) => a - b).map(limit => <option key={limit} value={limit}>{limit}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => { setAdditionalDeadlines(0); void saveLayout(defaultLayout) }} className={secondaryAction}>{tr('Reset to default')}</button>
          </div>
        </fieldset>}
      </section>}

      <p className="sr-only" role="status">{saving ? tr('Saving…') : announcement}</p>
      {visibleOrder.length === 0 && <div className="rounded-xl border border-edge-subtle bg-navy-800">
        <Empty>{tr(hasSections ? 'All dashboard sections are hidden.' : 'No dashboard modules are available.')}</Empty>
      </div>}
      {visibleOrder.includes('statistics') && (
        <section className="min-w-0 rounded-2xl border border-edge-subtle bg-navy-800" aria-labelledby="dashboard-statistics">
          <header className="px-4 py-3.5 sm:px-5">
            <h2 id="dashboard-statistics" className="text-[15px] font-semibold text-ink-primary">{tr(sectionTitles.statistics)}</h2>
          </header>
          <dl className="grid grid-flow-col auto-cols-fr divide-x divide-edge-subtle border-t border-edge-subtle">
            {canSeeIncidents && <Metric label={tr(sectionTitles.incidents)} value={activeIncidents.length}
              detail={tr('In investigation: {{count}}', { count: investigating })} icon={ShieldAlert} tone="red" />}
            {canSeeTasks && <Metric label={tr('Open tasks')} value={openTasks.length}
              detail={tr('In progress: {{count}} · Planned: {{planned}}', { count: inProgress, planned: openTasks.length - inProgress })} icon={CheckSquare} tone="blue" />}
            {canSeeDeadlines && <Metric label={tr(sectionTitles.deadlines)} value={deadlines.length}
              detail={tr('Today and the next {{count}} days', { count: deadlineWindow })} icon={CalendarClock} tone="amber" />}
          </dl>
        </section>
      )}
      <DashboardGrid className="gap-4 sm:gap-5">
        {movableOrder.map((id, index) => {
          const previous = movableOrder[index - 1]
          const next = movableOrder[index + 1]
          const title = tr(sectionTitles[id])
          const canMove = !!layout && !saving
          const moveButton = 'grid min-h-9 min-w-9 place-items-center rounded-lg text-ink-secondary hover:bg-navy-700 aria-disabled:opacity-40'
          return <div key={id} data-dashboard-tile={id}
            data-dragging={drag?.from === id || undefined} className="min-w-0 rounded-2xl">
            {renderTile(id, title, movableOrder.length > 1 && <div role="group" aria-label={tr('Reorder {{section}}', { section: title })}
              className="flex shrink-0 items-center gap-1">
              <button type="button" {...(canMove ? bindings(id, title) : {})}
                aria-label={tr('Drag {{section}}', { section: title })} title={tr('Drag {{section}}', { section: title })}
                aria-disabled={!canMove}
                onKeyDown={event => {
                  if (drag || !canMove || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
                  event.preventDefault()
                  const destination = event.key === 'ArrowUp' ? previous : next
                  if (destination) moveTile(id, destination)
                }}
                className="grid size-9 touch-none select-none place-items-center rounded-lg text-ink-secondary hover:bg-navy-700 aria-disabled:opacity-40 aria-[disabled=false]:cursor-grab aria-[disabled=false]:active:cursor-grabbing">
                <GripVertical size={17} aria-hidden="true" />
              </button>
              {preferencesOpen && <>
                <button type="button" aria-label={tr('Move {{section}} earlier', { section: title })} aria-disabled={!canMove || !previous}
                  onClick={() => { if (canMove && previous) moveTile(id, previous) }} className={moveButton}>
                  <ArrowUp size={15} aria-hidden="true" />
                </button>
                <button type="button" aria-label={tr('Move {{section}} later', { section: title })} aria-disabled={!canMove || !next}
                  onClick={() => { if (canMove && next) moveTile(id, next) }} className={moveButton}>
                  <ArrowDown size={15} aria-hidden="true" />
                </button>
              </>}
            </div>)}
          </div>
        })}
      </DashboardGrid>
    </div>
  )
}
