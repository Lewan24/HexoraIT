import type { DashboardLayout } from '../api/types'

export const dashboardSections = ['statistics', 'incidents', 'deadlines', 'reviews', 'tasks', 'audits', 'operations', 'contacts', 'activity', 'plans'] as const
export type DashboardSection = typeof dashboardSections[number]

const previousSections = ['incidents', 'tasks', 'deadlines', 'activity']
const legacyOrder: Record<string, DashboardSection> = {
  attention: 'statistics',
  'my-tasks': 'tasks',
  renewals: 'deadlines',
  warranties: 'deadlines',
  contracts: 'deadlines',
  roadmap: 'plans',
  'recent-docs': 'activity',
}

export function normalizeDashboardLayout(layout?: DashboardLayout | null) {
  const savedOrder = layout?.sectionOrder ?? []
  const wasFixed = savedOrder.join(',') === previousSections.join(',')
  const preferred = wasFixed ? [] : savedOrder.map(id => legacyOrder[id] ?? id)
  const sectionOrder = [...new Set(['statistics', ...preferred, ...dashboardSections])]
    .filter((id): id is DashboardSection => dashboardSections.some(section => section === id))
  const hidden = new Set(layout?.hiddenSections)
  if (!layout || wasFixed) hidden.add('plans')
  if (hidden.has('my-tasks')) hidden.add('tasks')
  if (hidden.has('roadmap')) hidden.add('plans')
  if (['renewals', 'warranties', 'contracts'].every(id => hidden.has(id))) hidden.add('deadlines')
  const limit = layout?.maxItems
  return {
    sectionOrder,
    hiddenSections: dashboardSections.filter(id => hidden.has(id)),
    maxItems: limit !== undefined && Number.isInteger(limit) && limit >= 1 && limit <= 10 ? limit : 4,
  }
}

export function dashboardPositions(heights: number[], columns: number, gap: number) {
  const bottoms = Array<number>(columns).fill(0)
  return heights.map(height => {
    const top = Math.min(...bottoms)
    const column = bottoms.indexOf(top)
    bottoms[column] = top + height + gap
    return { column, top }
  })
}

export function moveDashboardSection<T extends DashboardSection>(order: T[], from: T, to: T) {
  if (from === 'statistics' || to === 'statistics') return order
  const source = order.indexOf(from)
  const target = order.indexOf(to)
  if (source < 0 || target < 0 || source === target) return order
  const next = [...order]
  next.splice(source, 1)
  next.splice(target, 0, from)
  return next
}
