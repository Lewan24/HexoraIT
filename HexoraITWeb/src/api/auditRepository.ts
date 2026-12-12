import { http, qs } from './http'

export interface RepositoryState {
  available: boolean
  availability?: 'ready' | 'configuration-required' | 'session-store-unavailable' | 'demo'
  configurationIssue?: 'redis-missing' | 'redis-invalid' | 'session-key-missing' | 'session-key-invalid' | null
  initialized: boolean
  usedBytes?: number
  itemCount?: number
  allowPlainZip?: boolean
}
export interface RepositorySession { token: string; expiresAt: string; absoluteExpiry: string }
export interface AuditMaterialInput { name: string; description?: string; kind?: string; parentId?: string | null; expectedVersion?: string }
export interface AuditMaterial extends AuditMaterialInput {
  id: string
  isFolder: boolean
  createdBy: string
  createdAt: string
  updatedAt: string
  versionId?: string
  version?: number
  size?: number
  author?: string
}
export interface AuditVersion { id: string; number: number; size: number; createdAt: string; author?: string }
export interface AuditPasswordInput { password: string; confirmation?: string; understandsLoss?: boolean }

const path = (org: string, audit: string) => `/organizations/${org}/audit-history/${audit}/repository`
const headers = (token: string) => ({ 'X-Audit-Session': token })
const json = (method: string, token: string, value?: unknown) => ({
  method, headers: headers(token), body: value === undefined ? undefined : JSON.stringify(value),
})

export const auditRepositoryApi = {
  state: (org: string, audit: string) => http.get<RepositoryState>(path(org, audit) + '/state'),
  initialize: (org: string, audit: string, data: AuditPasswordInput) => http.post<void>(path(org, audit) + '/initialize', data),
  unlock: (org: string, audit: string, data: AuditPasswordInput) => http.post<RepositorySession>(path(org, audit) + '/unlock', data),
  extend: (org: string, audit: string, token: string) => http.request<RepositorySession>(path(org, audit) + '/extend', json('POST', token)),
  lock: (org: string, audit: string, token: string) => http.request<void>(path(org, audit) + '/lock', json('POST', token)),
  list: (org: string, audit: string, token: string, parent: string | null, search: string, sort: string, signal: AbortSignal) =>
    http.request<AuditMaterial[]>(path(org, audit) + '/materials' + qs({ parent, search, sort }), { headers: headers(token), signal }),
  folders: (org: string, audit: string, token: string) =>
    http.request<AuditMaterial[]>(path(org, audit) + '/materials?folders=true', { headers: headers(token) }),
  scopeChoices: (org: string, audit: string, token: string) =>
    http.request<AuditMaterial[]>(path(org, audit) + '/materials?allEntries=true', { headers: headers(token) }),
  folder: (org: string, audit: string, token: string, value: AuditMaterialInput) =>
    http.request<AuditMaterial>(path(org, audit) + '/folders', json('POST', token, value)),
  update: (org: string, audit: string, token: string, id: string, value: AuditMaterialInput) =>
    http.request<AuditMaterial>(path(org, audit) + '/materials/' + id, json('PUT', token, value)),
  copy: (org: string, audit: string, token: string, id: string, value: AuditMaterialInput) =>
    http.request<AuditMaterial>(path(org, audit) + '/materials/' + id + '/copy', json('POST', token, value)),
  remove: (org: string, audit: string, token: string, id: string) =>
    http.request<void>(path(org, audit) + '/materials/' + id, json('DELETE', token)),
  verify: (org: string, audit: string, token: string, id: string) =>
    http.request<{ valid: boolean; sha256: string }>(path(org, audit) + '/materials/' + id + '/verify', json('POST', token)),
  versions: (org: string, audit: string, token: string, id: string, signal: AbortSignal) =>
    http.request<AuditVersion[]>(path(org, audit) + '/materials/' + id + '/versions', { headers: headers(token), signal }),
  preview: (org: string, audit: string, token: string, id: string, versionId: string | undefined, signal: AbortSignal) =>
    http.response(path(org, audit) + '/materials/' + id + '/preview' + qs({ versionId }), { headers: headers(token), signal }),
  download: (org: string, audit: string, token: string, id: string, data: { mode: string; auditPassword: string; versionId?: string }, signal: AbortSignal) =>
    http.response(path(org, audit) + '/materials/' + id + '/download', { ...json('POST', token, data), signal }),
  zip: (org: string, audit: string, token: string, data: {
    auditPassword: string; accountPassword: string; plaintext: boolean; confirmPlaintext: boolean;
    includeManifest: boolean; wholeRepository: boolean; materialIds?: string[],
  }, signal: AbortSignal) => http.response(path(org, audit) + '/zip', { ...json('POST', token, data), signal }),
  importContainer: (org: string, audit: string, token: string, file: File,
    data: { name: string; kind: string; parentId: string | null; exportPassword: string }, signal: AbortSignal) => {
    const form = new FormData()
    form.append('metadata', new Blob([JSON.stringify(data)], { type: 'application/json' }))
    form.append('container', file)
    return http.request<AuditMaterial>(path(org, audit) + '/import', { method: 'POST', headers: headers(token), body: form, signal })
  },
  changePassword: (org: string, audit: string, token: string, data: {
    auditPassword: string; accountPassword: string; newPassword: string; confirmation: string,
  }) => http.request<void>(path(org, audit) + '/change-password', json('POST', token, data)),
  upload: (org: string, audit: string, token: string, file: File, value: AuditMaterialInput, signal: AbortSignal) => {
    const bytes = new TextEncoder().encode(JSON.stringify(value))
    const encoded = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    return http.request<AuditMaterial>(path(org, audit) + '/upload', {
      method: 'POST', headers: { ...headers(token), 'Content-Type': 'application/octet-stream', 'X-Audit-Material': encoded }, body: file, signal,
    })
  },
}
