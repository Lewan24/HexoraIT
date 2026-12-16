export interface CountHeader { id: string; startedAt: string; closedAt: string | null }
export interface CountRow {
  assetId: string; name: string; locationId: string | null; location: string; expected: boolean
  seenAt: string | null; foundId: string | null; found: string | null
}
export interface CountSheet extends CountHeader { rows: CountRow[]; version: number; closedEarly?: boolean }

export function assetLink(base: string, org: string, id: string) {
  const url = new URL(base)
  url.search = new URLSearchParams({ view: 'asset-detail', org, item: id }).toString()
  url.hash = ''
  return url.href
}

export function scannedId(text: string, base: string, org: string) {
  try {
    const url = new URL(text)
    const here = new URL(base)
    if (url.origin !== here.origin || url.pathname !== here.pathname || url.searchParams.get('org') !== org ||
        url.searchParams.get('view') !== 'asset-detail') return null
    return url.searchParams.get('item')
  } catch { return null }
}

export function result(row: CountRow) {
  if (!row.expected) return 'Extra'
  if (!row.seenAt) return 'Missing'
  if (row.foundId && row.foundId !== row.locationId) return 'Different location'
  return 'Confirmed'
}

export function totals(sheet?: CountSheet) {
  const counts = { Confirmed: 0, Missing: 0, 'Different location': 0, Extra: 0 }
  for (const row of sheet?.rows ?? []) counts[result(row)]++
  return counts
}

export function csv(rows: string[][]) {
  const cell = (s: string) => '"' + (/^[\s\uFEFF]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
  return '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n')
}

export function download(data: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(data)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
