import DashboardGrid from './DashboardGrid'
import { useAuth } from '../context/useAuth'
import { moveDashboardSection } from '../lib/dashboardLayout'
import { useDashboardDrag } from '../lib/useDashboardDrag'
import { useEffect, useState } from 'react'
import { CalendarClock, CheckSquare, ChevronRight, ClipboardList, GripVertical, Loader2, RefreshCw, ShieldAlert, Target } from 'lucide-react'
import { dashboardApi, type WorkspaceEntry } from '../api/resources'
import type { OrgMembership } from '../api/types'
import { dashboardDay, deadlineWindow, formatDashboardDay, localDashboardDay } from '../lib/dashboardDates'
import { locale, tr } from '../i18n'

const metrics = [
  ['tasks', 'Open tasks', CheckSquare, 'text-blue-400 bg-blue-500/10'],
  ['incidents', 'Active incidents', ShieldAlert, 'text-red-400 bg-red-500/10'],
  ['plans', 'Active plans', Target, 'text-emerald-400 bg-emerald-500/10'],
  ['audits', 'Audits to work on', ClipboardList, 'text-violet-400 bg-violet-500/10'],
] as const
const labels = { tasks: 'Tasks', incidents: 'Incidents', plans: 'Plans', audits: 'Audits', licenses: 'Licenses', warranty: 'Warranty', contracts: 'Contracts' }
const severity = ['critical', 'high', 'medium', 'low']
type Category = typeof metrics[number][0]
type Tile = Category | 'deadlines'
const defaultOrder: Tile[] = ['tasks', 'deadlines', 'incidents', 'plans', 'audits']

function readOrder(key: string) {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (Array.isArray(saved) && saved.length === defaultOrder.length && defaultOrder.every(id => saved.includes(id))) return saved as Tile[]
  } catch { /* Storage may be disabled. */ }
  return defaultOrder
}

export default function WorkspaceOverview({ organizations, open }: {
  organizations: OrgMembership[]
  open: (org: OrgMembership, view: WorkspaceEntry['view'], id: string) => void
}) {
  const [data, setData] = useState<WorkspaceEntry[] | null>()
  const [revision, setRevision] = useState(0)
  const { user } = useAuth()
  const key = 'hexorait.overview.order.' + user?.id
  const [order, setOrder] = useState(() => readOrder(key))
  const [limits, setLimits] = useState<Partial<Record<Tile, number>>>({})
  const [announcement, announce] = useState('')
  const title = (id: Tile) => tr(id === 'deadlines' ? 'Deadlines' : labels[id])
  function move(from: Tile, to: Tile) {
    const next = moveDashboardSection(order, from, to)
    setOrder(next)
    announce(tr('Moved {{section}} to position {{position}}', { section: title(from), position: next.indexOf(from) + 1 }))
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* Keep this session's order. */ }
  }
  const { drag, bindings } = useDashboardDrag(move, order)
  const preview = drag?.to ? moveDashboardSection(order, drag.from, drag.to) : order
  useEffect(() => {
    let cancelled = false
    let pending = false
    const load = async () => {
      if (pending || document.hidden) return
      pending = true
      try {
        const result = await dashboardApi.overview()
        if (!cancelled) setData(result)
      } catch {
        if (!cancelled) setData(null)
      } finally { pending = false }
    }
    void load()
    const timer = window.setInterval(load, 60000)
    document.addEventListener('visibilitychange', load)
    window.addEventListener('organization-access-changed', load)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
      window.removeEventListener('organization-access-changed', load)
    }
  }, [revision])
  const refresh = () => { setData(undefined); setRevision(value => value + 1) }
  if (data === undefined) return <div role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-ink-muted"><Loader2 className="animate-spin" size={18}/>{tr('loading...')}</div>
  if (!data) return <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-500/25 p-4 text-sm text-ink-secondary">
    {tr('Could not load the workspace overview.')}<button className="p-2 text-ink-link" onClick={refresh}>{tr('Retry')}</button>
  </div>

  const byId = new Map(organizations.map(org => [org.id, org]))
  const today = localDashboardDay(new Date())
  const rows = data.flatMap(entry => {
    const org = byId.get(entry.organizationId)
    return org ? [{ ...entry, org, day: dashboardDay(entry.date ?? '') }] : []
  })
  type Row = typeof rows[number]
  const byDate = (a: Row, b: Row) => (a.day ?? Infinity) - (b.day ?? Infinity) || a.title.localeCompare(b.title, locale())
  const deadlines = rows.filter(r => r.day !== undefined && r.day <= today + deadlineWindow &&
    (r.day >= today || r.view === 'tasks' || r.view === 'plans' || r.view === 'audits')).sort(byDate)
  const groups = {
    tasks: rows.filter(r => r.view === 'tasks').sort(byDate),
    incidents: rows.filter(r => r.view === 'incidents').sort((a, b) => severity.indexOf(a.status!) - severity.indexOf(b.status!)),
    plans: rows.filter(r => r.view === 'plans').sort(byDate),
    audits: rows.filter(r => r.view === 'audits').sort(byDate),
  }
  const details = {
    tasks: [groups.tasks.filter(r => r.status === 'todo').length, 'Awaiting start'],
    incidents: [groups.incidents.filter(r => r.status === 'critical').length, 'Critical incidents'],
    plans: [groups.plans.filter(r => r.status === 'in-progress').length, 'In progress'],
    audits: [groups.audits.filter(r => r.status === 'planned').length, 'Planned audits'],
  } as const
  const list = (id: Tile, index: number) => {
    const dates = id === 'deadlines'
    const items = dates ? deadlines : groups[id]
    const count = limits[id] ?? 5
    return <div key={id} id={'overview-' + id} tabIndex={-1} data-dashboard-tile={id} data-dragging={drag?.from === id || undefined}
      className="min-w-0 scroll-mt-4 rounded-2xl focus:outline-2 focus:outline-blue-500">
      <section className="overflow-hidden rounded-2xl border border-edge-subtle bg-navy-800">
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-edge-subtle px-3 py-2 sm:px-4">
        <div className="flex items-center gap-2">
          <button {...bindings(id, title(id))} aria-label={tr('Drag {{section}}', { section: title(id) })}
            className="grid size-9 touch-none cursor-grab select-none place-items-center rounded-lg text-ink-secondary hover:bg-navy-700 active:cursor-grabbing"
            onKeyDown={event => {
              if (drag || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
              event.preventDefault()
              const target = order[index + (event.key === 'ArrowUp' ? -1 : 1)]
              if (target) move(id, target)
            }}>
            <GripVertical size={17}/>
          </button>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
            {dates && <CalendarClock size={17} className="text-orange-400"/>}
            {title(id)} <span className="text-xs font-medium text-ink-muted">{items.length}</span>
          </h2>
        </div>
        {dates && <span className="text-xs text-ink-muted">{tr('Overdue and next 30 days')}</span>}
        {id === 'tasks' && <button onClick={refresh} title={tr('Refresh')} aria-label={tr('Refresh')} className="rounded-lg p-2 text-ink-muted hover:bg-navy-700 hover:text-ink-primary"><RefreshCw size={15}/></button>}
      </header>
      {!items.length && <p className="p-6 text-center text-sm text-ink-muted">{tr(dates ? 'No deadlines in this period.' : 'No active items in this category.')}</p>}
      {items.slice(0, count).map(row => {
        const late = row.day !== undefined && row.day < today
        const date = row.day === undefined ? '' : row.day === today ? tr('Today') : formatDashboardDay(row.day, locale())
        return <button key={row.view + row.id + row.status} onClick={() => open(row.org, row.view, row.id)}
          className="flex w-full items-center gap-3 border-b border-edge-subtle px-4 py-3 text-left last:border-0 hover:bg-navy-700 sm:px-5">
          <span className="hidden size-8 shrink-0 place-items-center rounded-lg text-xs font-semibold text-white sm:grid" style={{ backgroundColor: row.org.color }}>{row.org.initials}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-ink-primary" title={row.title}>{row.title}</span>
            <span className="mt-1 block truncate text-xs text-ink-muted">{row.org.name} · {tr(dates && row.view !== 'contracts' ? labels[row.view] : row.status ?? '')}</span>
          </span>
          {date && <span className={'text-right text-xs tabular-nums ' + (late ? 'text-red-400' : 'text-ink-secondary')}>
            {late && <span className="block">{tr('Overdue')}</span>}{date}
          </span>}
          <ChevronRight className="shrink-0 text-ink-muted" size={15}/>
        </button>
      })}
      {items.length > count && <button className="w-full p-3 text-sm text-ink-link hover:bg-navy-700" onClick={() => setLimits({ ...limits, [id]: count + 10 })}>{tr('Show more')}</button>}
      </section>
    </div>
  }
  return <section className="space-y-4" aria-label={tr('Workspace overview')}>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {metrics.map(([key, title, Icon, tone]) => <button key={key} aria-controls={'overview-' + key}
        onClick={() => {
          const panel = document.getElementById('overview-' + key)
          panel?.focus({ preventScroll: true })
          panel?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
        }}
        className="rounded-2xl border border-edge-subtle bg-navy-800 p-3 text-left transition-colors hover:border-blue-500/50 hover:bg-blue-500/10 sm:p-5">
        <span className="flex items-center justify-between gap-2">
          <span className="text-2xl font-semibold tabular-nums text-ink-primary sm:text-3xl">{groups[key].length}</span>
          <span className={'grid size-8 place-items-center rounded-lg ' + tone}><Icon size={17}/></span>
        </span>
        <span className="mt-3 block text-sm font-medium text-ink-primary">{tr(title)}</span>
        <span className="mt-1 block text-xs text-ink-muted">{tr(details[key][1])} · {details[key][0]}</span>
      </button>)}
    </div>
    <p role="status" className="sr-only">{announcement}</p>
    <DashboardGrid className="gap-4">{preview.map(list)}</DashboardGrid>
  </section>
}
