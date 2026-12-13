import { http } from './http'

export type AuditStatus = 'planned' | 'in-progress' | 'paused' | 'completed' | 'archived' | 'cancelled'
export interface OrganizationAudit {
  id: string
  title: string
  auditDate: string
  status: AuditStatus
  number?: string
  auditedOrganization?: string
}
export interface AuditDetails extends OrganizationAudit {
  auditType: string
  scope: string
  description: string
  responsiblePerson: string
  notes: string
  startedOn: string | null
  plannedCompletionOn: string | null
  completedOn: string | null
  createdAt: string | null
  updatedAt: string | null
  revision: string
}
export type AuditInput = Omit<AuditDetails, 'id' | 'createdAt' | 'updatedAt' | 'revision'> & {
  revision?: string
  auditPassword?: string
  passwordConfirmation?: string
  understandsPasswordLoss?: boolean
}
export interface AuditAttachment { id: string; fileName: string; size: number }
export interface AuditUpdate {
  id: string
  author: string
  createdAt: string
  status: AuditStatus
  note: string
  attachments: AuditAttachment[]
}
interface Page<T> { items: T[]; more: boolean }

const path = (orgId: string) => `/organizations/${orgId}/audit-history`
export const organizationAuditsApi = {
  list: (orgId: string, page: number, archived = false) =>
    http.get<Page<OrganizationAudit> & { repositoryAvailable?: boolean }>(`${path(orgId)}?page=${page}&archived=${archived}`),
  actionable: (orgId: string) =>
    http.get<Page<OrganizationAudit>>(`${path(orgId)}?actionable=true`),
  details: (orgId: string, id: string) => http.get<AuditDetails>(`${path(orgId)}/${id}`),
  create: (orgId: string, id: string, data: AuditInput) => http.post<AuditDetails>(`${path(orgId)}/${id}`, data),
  update: (orgId: string, id: string, data: AuditInput) => http.put<AuditDetails>(`${path(orgId)}/${id}`, data),
  updates: (orgId: string, id: string, page: number) => http.get<Page<AuditUpdate>>(`${path(orgId)}/${id}/updates?page=${page}`),
  append: (orgId: string, id: string, updateId: string, form: FormData) =>
    http.postForm<void>(`${path(orgId)}/${id}/updates/${updateId}`, form),
  download: (orgId: string, id: string, attachmentId: string) =>
    http.getBlob(`${path(orgId)}/${id}/attachments/${attachmentId}`),
}
