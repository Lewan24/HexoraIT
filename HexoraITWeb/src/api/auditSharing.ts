import { http, qs } from './http'
import { ApiError } from './errors'

export interface ShareSettings {
  name: string
  publicTitle: string
  publicDescription: string
  expiresAt: string
  preview: boolean
  download: boolean
  archive: boolean
  downloadLimit?: number | null
  allowedIps: string[]
  denialRedirect?: string
}

export interface ShareLink extends ShareSettings {
  id: string
  code: string
  createdBy: string
  createdAt: string
  enabled: boolean
  revoked: boolean
  downloadsUsed: number
  scopeCount: number
  creator?: string
  views?: number
  successfulLogins?: number
  failedLogins?: number
  blocked?: number
  lastActivity?: string
}

export interface ShareBlock {
  address: string
  failures: number
  blockedAt?: string
  blockedUntil?: string
  permanent: boolean
  reason: string
}

interface ShareScopeItem { id: string; parentId?: string; isFolder: boolean; name: string }
interface Page<T> { items: T[]; more: boolean }
export interface ShareEvent {
  id: number
  createdAt: string
  action: string
  outcome: string
  address: string
  targetAddress?: string
  userAgent: string
  sessionId?: string
  entryId?: string
  actorId?: string
}
export interface ShareStatistics {
  views: number
  successfulLogins: number
  failedLogins: number
  uniqueAddresses: number
  filesDownloaded: number
  archivesDownloaded: number
  activeBlocks: number
  lastActivity?: string
  timeline: { day: string; views: number; downloads: number; failedLogins: number }[]
}
export type ShareFilters = Record<'from' | 'to' | 'ip' | 'action' | 'outcome', string>
const privatePath = (org: string, audit: string) => `/organizations/${org}/audit-history/${audit}/repository/shares`
const unlockHeader = (token: string) => ({ 'X-Audit-Session': token })

export const auditSharingApi = {
  list: (org: string, audit: string) =>
    http.get<{ available: boolean; defaultLifetimeDays: number; maximumLifetimeDays?: number; canCreate: boolean; links: ShareLink[] }>(privatePath(org, audit)),
  create: (org: string, audit: string, token: string, data: ShareSettings & {
    password: string; auditPassword: string; accountPassword: string; wholeRepository: boolean;
    confirmWholeRepository: boolean; materialIds: string[],
  }) => http.request<{ id: string; code: string; expiresAt: string }>(privatePath(org, audit), {
    method: 'POST', headers: unlockHeader(token), body: JSON.stringify(data),
  }),
  edit: (org: string, audit: string, id: string, data: ShareSettings) =>
    http.put<void>(privatePath(org, audit) + '/' + id, data),
  action: (org: string, audit: string, id: string, action: string,
    passwords?: { previousPassword: string; newPassword: string; accountPassword: string }) =>
    http.post<{ code: string }>(privatePath(org, audit) + '/' + id + '/action', { action, ...passwords }),
  scope: (org: string, audit: string, id: string, token: string) =>
    http.request<ShareScopeItem[]>(privatePath(org, audit) + '/' + id + '/scope', { headers: unlockHeader(token) }),
  removeScope: (org: string, audit: string, id: string, entry: string) =>
    http.delete<void>(privatePath(org, audit) + '/' + id + '/scope/' + entry),
  blocks: (org: string, audit: string, id: string, page: number) =>
    http.get<Page<ShareBlock>>(privatePath(org, audit) + '/' + id + '/blocks?page=' + page),
  block: (org: string, audit: string, id: string, data: { address: string; minutes?: number; permanent?: boolean; unblock?: boolean }) =>
    http.post<void>(privatePath(org, audit) + '/' + id + '/blocks', data),
  statistics: (org: string, audit: string, id: string, filters: ShareFilters, signal: AbortSignal) =>
    http.request<ShareStatistics>(privatePath(org, audit) + '/' + id + '/statistics' + qs(filters), { signal }),
  events: (org: string, audit: string, id: string, filters: ShareFilters, page: number, signal: AbortSignal) =>
    http.request<Page<ShareEvent>>(privatePath(org, audit) + '/' + id + '/events' + qs({ ...filters, page: String(page) }), { signal }),
  csv: (org: string, audit: string, id: string, filters: ShareFilters, signal: AbortSignal) =>
    http.response(privatePath(org, audit) + '/' + id + '/events.csv' + qs(filters), { signal }),
}

export interface PublicInfo {
  publicTitle: string
  publicDescription: string
  expiresAt: string
  preview: boolean
  download: boolean
  archive: boolean
}
export interface PublicSession { token: string; expiresAt: string; link: PublicInfo }
export interface PublicAuditMaterial { id: string; parentId?: string; name: string; folder: boolean; size?: number }

const publicPath = http.resolveUrl('/audit-share')
async function publicRequest(path: string, options: { token?: string; value?: unknown; signal?: AbortSignal } = {}) {
  const response = await fetch(publicPath + path, {
    method: options.value === undefined ? 'GET' : 'POST',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: options.signal,
    headers: {
      ...(options.token && { 'X-Public-Audit-Session': options.token }),
      ...(options.value !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: options.value === undefined ? undefined : JSON.stringify(options.value),
  })
  if (!response.ok) {
    const details: unknown = await response.json().catch(() => undefined)
    throw new ApiError(response.status, 'Access denied', details)
  }
  return response
}

export const publicAuditApi = {
  info: async (code: string, signal: AbortSignal) =>
    (await publicRequest('/info', { value: { code }, signal })).json() as Promise<PublicInfo>,
  authenticate: async (code: string, password: string) =>
    (await publicRequest('/authenticate', { value: { code, password } })).json() as Promise<PublicSession>,
  list: async (token: string, parent: string | null, search: string, page: number, signal: AbortSignal) =>
    (await publicRequest('/materials', { token, value: { parent, search, page }, signal })).json() as Promise<Page<PublicAuditMaterial>>,
  preview: (token: string, id: string, signal: AbortSignal) => publicRequest('/materials/' + id + '/preview', { token, signal }),
  download: (token: string, id: string, signal: AbortSignal) => publicRequest('/materials/' + id + '/download', { token, signal }),
  zip: (token: string, password: string, signal: AbortSignal) => publicRequest('/zip', { token, value: { password }, signal }),
  logout: (token: string) => publicRequest('/logout', { token, value: {} }),
  redirectDenied: (code: string) => {
    const form = document.createElement('form')
    form.action = publicPath + '/denied'
    form.method = 'POST'
    const locator = document.createElement('input')
    locator.type = 'hidden'
    locator.name = 'code'
    locator.value = code
    form.append(locator)
    document.body.append(form)
    form.submit()
    form.remove()
  },
}
