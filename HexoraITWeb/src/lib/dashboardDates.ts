const DAY = 86_400_000
export const deadlineWindow = 30

// API dates are calendar dates. Use UTC for arithmetic to avoid DST and timezone shifts.
export function dashboardDay(value: string) {
  const date = value.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= '0001-01-01') return undefined
  const time = Date.parse(date)
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) return undefined
  return time / DAY
}

export function localDashboardDay(now: Date) {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY
}

export function formatDashboardDay(day: number, language: string) {
  return new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(day * DAY)
}
