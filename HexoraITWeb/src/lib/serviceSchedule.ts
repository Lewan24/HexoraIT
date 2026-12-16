export function nextServiceDate(start: string, period: string, days: number, after = start): string {
  const anchor = new Date(start + 'T00:00:00Z')
  const last = new Date(after + 'T00:00:00Z')
  if (!Number.isFinite(+anchor) || !Number.isFinite(+last)) return ''
  let due: Date
  if (period === 'Other') {
    if (!Number.isInteger(days) || days < 1 || days > 36500) return ''
    const step = days * 86400000
    due = new Date(+anchor + Math.max(1, Math.floor((+last - +anchor) / step) + 1) * step)
  } else {
    if (!['Monthly', 'Quarterly', 'Yearly'].includes(period)) return ''
    const months = period === 'Yearly' ? 12 : period === 'Quarterly' ? 3 : 1
    const elapsed = (last.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + last.getUTCMonth() - anchor.getUTCMonth()
    let count = Math.max(1, Math.floor(elapsed / months))
    do {
      due = new Date(+anchor)
      due.setUTCDate(1)
      due.setUTCMonth(anchor.getUTCMonth() + months * count++ + 1, 0)
      due.setUTCDate(Math.min(anchor.getUTCDate(), due.getUTCDate()))
    } while (due <= last)
  }
  return due.getUTCFullYear() <= 9999 ? due.toISOString().slice(0, 10) : ''
}
