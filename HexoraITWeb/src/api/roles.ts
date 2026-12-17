import { http } from './http'
import type { OrganizationAccess, OrganizationRole, OrgRole, ResourcePermission } from './types'

export interface SupportCard { company: string; caretakerId: string; phone: string; email: string; logo?: string }

export const rolesApi = {
  createClient: (orgId: string, data: { email: string; displayName: string; password: string; supportCard?: SupportCard | null }) => http.post(`/organizations/${orgId}/clients`, data),
  support: (org: string, id: string) => http.get<{ card: SupportCard | null }>(`/organizations/${org}/clients/${id}/support`),
  saveSupport: (org: string, id: string, card: SupportCard | null) => http.put(`/organizations/${org}/clients/${id}/support`, { card }),
  clientPermissions: (orgId: string, clientId: string) => http.getAllPages<ResourcePermission>(`/organizations/${orgId}/clients/${clientId}/permissions`),
  saveClientPermissions: (orgId: string, clientId: string, data: Omit<OrganizationRole, 'id'>) => http.put(`/organizations/${orgId}/clients/${clientId}/permissions`, data),
  copy: (orgId: string, roleId: string, organizationIds: string[], overwrite = false) => http.post(`/organizations/${orgId}/roles/${roleId}/copy`, { organizationIds, overwrite }),
  access: (orgId: string) => http.get<OrganizationAccess>(`/organizations/${orgId}/permissions`),
  list: (orgId: string) => http.getAllPages<OrganizationRole>(`/organizations/${orgId}/roles`),
  create: (orgId: string, role: Omit<OrganizationRole, 'id'>) =>
    http.post<OrganizationRole>(`/organizations/${orgId}/roles`, role),
  update: (orgId: string, role: OrganizationRole) =>
    http.put<void>(`/organizations/${orgId}/roles/${role.id}`, role),
  delete: (orgId: string, roleId: string) => http.delete<void>(`/organizations/${orgId}/roles/${roleId}`),
  assign: (orgId: string, userId: string, role: OrgRole, customRoleId?: string) =>
    http.put<void>(`/organizations/${orgId}/members/${userId}/role`, { role, customRoleId }),
  resources: (orgId: string, resource: string) =>
    http.getAllPages<{ id: string; name: string }>(`/organizations/${orgId}/role-resources/${resource}`),
}
