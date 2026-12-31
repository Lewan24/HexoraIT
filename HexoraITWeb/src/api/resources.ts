import { http, qs } from './http'
import type { PasswordImportEntry } from '../lib/passwordImport'
import type { InventoryEntry, InventoryRevision, InventoryValues, PasswordFolder, ArticleRecord, ArticleCommand } from './types'
import type {
  CreateOrganizationInput, OrganizationInput, Asset, AssetLocation, AssetHistoryPage, AssetRelation, RelationKind, PasswordEntry, Subnet, IPEntry, IpReservationTarget, License, Contact, Contract,
  Plan, Incident, KnowledgeArticle, Task, Group, WarrantyItem,
  Organization, OrganizationSummary,
  OrgMember, OrgMembership,
  OrgRole,
  AdminUser,
  SystemRole,
  Project,
  DashboardLayout,
  FileFolder,
  StoredFile,
} from './types'

const requiredApiDate = (value: string) => value || '0001-01-01'

export const adminApi = {
  getUsers: () => http.getAllPages<AdminUser>('/admin/users'),
  updateUser: (id: string, displayName: string, email: string) =>
    http.put<AdminUser>(`/admin/users/${id}`, { displayName, email }),
  createUser: (email: string, displayName: string, password: string, systemRole: SystemRole) => http.post<AdminUser>('/admin/users', {email, displayName, password, systemRole}),
  setBlocked: (id: string, blocked: boolean) => http.patch<void>(`/admin/users/${id}/block${qs({ blocked: blocked ? 'true' : 'false' })}`),
  setRole: (id: string, systemRole: SystemRole) => http.patch<void>(`/admin/users/${id}/role`, { systemRole }),
  resetPassword: (id: string, newPassword: string) => http.post<void>(`/admin/users/${id}/reset-password`, { newPassword }),
}

export interface WorkspaceEntry {
  organizationId: string
  id: string
  view: 'tasks' | 'incidents' | 'plans' | 'audits' | 'licenses' | 'warranty' | 'contracts'
  title: string
  date: string | null
  status: string | null
}

export const dashboardApi = {
  overview: () => http.get<WorkspaceEntry[]>('/workspace-overview'),
  get: async (organizationId: string) =>
    await http.get<DashboardLayout | null | undefined>(`/dashboard-layout${qs({ organizationId })}`) ?? null,
  save: (organizationId: string, layout: DashboardLayout) =>
    http.put<void>(`/dashboard-layout${qs({ organizationId })}`, layout),
  reset: (organizationId: string) => http.delete<void>(`/dashboard-layout${qs({ organizationId })}`),
}

export const organizationsApi = {
  getCustomization: (id: string) => http.get<{ hiddenModules: string[] }>(`/organizations/${id}/customization`),
  saveCustomization: (id: string, hiddenModules: string[]) => http.put<void>(`/organizations/${id}/customization`, { hiddenModules }),
  getAll: () => http.getAllPages<OrgMembership>('/organizations'),
  getDeleted: () => http.getAllPages<OrganizationSummary>('/organizations/deleted'),
  getById: (id: string) => http.get<Organization>(`/organizations/${id}`),
  create: (data: CreateOrganizationInput) => http.post<Organization>('/organizations', data),
  update: (id: string, data: OrganizationInput) => http.put<void>(`/organizations/${id}`, data),
  getMembers: (id: string) => http.getAllPages<OrgMember>(`/organizations/${id}/members`),
  memberCandidates: (id: string) => http.getAllPages<Pick<OrgMember, 'userId' | 'displayName' | 'email'>>(`/organizations/${id}/member-candidates`),
  inviteMember: (id: string, email: string, role: OrgRole, customRoleId?: string) =>
    http.post<OrgMember>(`/organizations/${id}/members`, { email, role, customRoleId }),
  removeMember: (id: string, userId: string) => http.delete<void>(`/organizations/${id}/members/${userId}`),
  archive: (id: string) => http.post<void>(`/organizations/${id}/archive`),
  unarchive: (id: string) => http.post<void>(`/organizations/${id}/unarchive`),
  softDelete: (id: string) => http.delete<void>(`/organizations/${id}`),
  restore: (id: string) => http.post<void>(`/organizations/${id}/restore`),
}

export interface OrganizationActivityItem {
  id: string
  occurredAt: string
  actorId: string
  actorName: string | null
  action: string
  resource: string
  resourceId: string
  resourceName: string | null
  previousName: string | null
}

export interface OrganizationActivityPage {
  page: number
  retentionDays: number
  hasMore: boolean
  items: OrganizationActivityItem[]
}

export const organizationActivityApi = {
  getPage: (id: string, page: number) => http.get<OrganizationActivityPage>(`/organizations/${id}/activity?page=${page}`),
  saveSettings: (id: string, retentionDays: number) => http.put<{ retentionDays: number }>(`/organizations/${id}/activity/settings`, { retentionDays }),
  export: (id: string) => http.getBlob(`/organizations/${id}/activity/export`),
}

const locationsUrl = (organizationId: string) => `/assets/locations${qs({ organizationId })}`
export const assetsApi = {
  hierarchy: (organizationId: string) => http.get<import("./types").AssetHierarchyLink[]>(`/assets/hierarchy${qs({ organizationId })}`),
  wiring: (id: string) => http.get<import('./types').Wiring>(`/assets/${id}/wiring`),
  routeCable: (cable: import('./types').NetworkCable, rackId?: string, organizerId?: string) =>
    http.put<void>(`/assets/${cable.switchId}/wiring/route`,{cable,rackId,organizerId}),
  wire: (cable: import('./types').NetworkCable) => http.put<void>(`/assets/${cable.switchId}/wiring`,cable),
  disconnectPorts: (rack: string, input: import('./types').DisconnectPortsInput) =>
    http.put<void>(`/assets/${rack}/disconnect-ports`, input),
  patchCord: (rack: string, mount: string, cord: import('./types').PatchCord, disconnect: boolean) =>
    http.put<void>(`/assets/${rack}/relations/${mount}/patch-cord?disconnect=${disconnect}`, cord),
  moveMount: (id: string, mount: string, firstUnit: number, height: number, destinationRackId?: string, panel = false) =>
    http.put<void>(`/assets/${id}/relations/${mount}/position`, { firstUnit, height, destinationRackId, panel }),
  photos: (id: string, changes: import('./types').PhotoChange[]) => http.put<void>(`/assets/${id}/photos`, changes),
  hardware: (id: string, input: import('./types').HardwareInput) => http.put<void>(`/assets/${id}/hardware`, input),
  renameLocation: (org: string, id: string, name: string) =>
    http.put<void>(`/assets/locations/${id}${qs({ organizationId: org })}`, { name }),
  deleteLocation: (org: string, id: string) =>
    http.delete<void>(`/assets/locations/${id}${qs({ organizationId: org })}`),
  locations: (org: string) => http.get<AssetLocation[]>(locationsUrl(org)),
  createLocation: (org: string, name: string, parentId: string | null) =>
    http.post<AssetLocation>(locationsUrl(org), { name, parentId }),
  move: (org: string, assetIds: string[], locationId: string | null) =>
    http.patch<void>(locationsUrl(org), { assetIds, locationId }),
  history: (id: string, page: number) => http.get<AssetHistoryPage>(`/assets/${id}/history?page=${page}`),
  relations: (id: string) => http.get<AssetRelation[]>(`/assets/${id}/relations`),
  addRelation: (id: string, targetId: string, kind: RelationKind, mount?: Pick<AssetRelation, 'firstUnit' | 'height' | 'face'>) =>
    http.post<AssetRelation>(`/assets/${id}/relations`, { targetId, kind, ...mount }),
  removeRelation: (id: string, relationId: string) => http.delete<void>(`/assets/${id}/relations/${relationId}`),
  getAll: (organizationId: string) => http.getAllPages<Asset>(`/assets${qs({ organizationId })}`),
  create: (organizationId: string, data: Omit<Asset, 'id' | 'updatedAt'>) =>
    http.post<Asset>(`/assets${qs({ organizationId })}`, data),
  update: (id: string, data: Omit<Asset, 'id' | 'updatedAt'>) => http.put<void>(`/assets/${id}`, data),
  delete: (id: string) => http.delete<void>(`/assets/${id}`),
  toggleStar: (id: string) => http.patch<{ starred: boolean }>(`/assets/${id}/star`),
}

export const passwordsApi = {
  trashMany: (organizationId: string, ids: string[]) => http.post<void>(`/passwords/trash${qs({ organizationId })}`, ids),
  folders: (organizationId: string) => http.get<PasswordFolder[]>(`/passwords/folders${qs({ organizationId })}`),
  createFolder: (organizationId: string, name: string, parentId: string | null) =>
    http.post<PasswordFolder>(`/passwords/folders${qs({ organizationId })}`, { name, parentId }),
  renameFolder: (organizationId: string, id: string, name: string) =>
    http.put<PasswordFolder>(`/passwords/folders/${id}${qs({ organizationId })}`, { name }),
  deleteFolder: (organizationId: string, id: string, destinationId: string | null) =>
    http.delete<void>(`/passwords/folders/${id}${qs({ organizationId, destinationId: destinationId ?? undefined })}`),
  moveFolder: (organizationId: string, id: string, folderId: string | null) =>
    http.patch<PasswordFolder>(`/passwords/folders/${id}/move${qs({ organizationId })}`, { folderId }),
  move: (id: string, folderId: string | null) => http.patch<PasswordEntry>(`/passwords/${id}/move`, { folderId }),
  trash: (organizationId: string) => http.getAllPages<PasswordEntry>(`/passwords/trash${qs({ organizationId })}`),
  restore: (id: string) => http.post<PasswordEntry>(`/passwords/trash/${id}/restore`),
  getAll: (organizationId: string) => http.getAllPages<PasswordEntry>(`/passwords${qs({ organizationId })}`),
  import: (organizationId: string, entries: PasswordImportEntry[]) =>
    http.post<PasswordEntry[]>(`/passwords/import${qs({ organizationId })}`, entries),
  reveal: (id: string) => http.get<string>(`/passwords/${id}/reveal`),
  create: (organizationId: string, data: Omit<PasswordEntry, 'id' | 'updatedAt' | 'strength'> & { password: string }) =>
    http.post<PasswordEntry>(`/passwords${qs({ organizationId })}`, data),
  update: (id: string, data: Omit<PasswordEntry, 'id' | 'updatedAt' | 'strength'> & { password?: string; setFolder?: boolean }) =>
    http.put<void>(`/passwords/${id}`, data),
  delete: (id: string) => http.delete<void>(`/passwords/${id}`),
  toggleStar: (id: string) => http.patch<{ starred: boolean }>(`/passwords/${id}/star`),
}

export interface NetworkReservation {
  entryId: string; subnetId: string; subnetName: string; cidr: string; ip: string
  label: string; plainText?: string | null; notes: string; assignedAssetId?: string | null
  assetId: string; assetName: string; assetType: string; location: string; serial?: string | null
  previousIp?: string | null; confirmation: string
}

export interface NetworkSyncResult {
  reservations: NetworkReservation[]
  added: number; updated: number; unchanged: number; skipped: number; issueCount: number
  issues: { assetId: string | null; name: string; ip: string; reason: string }[]
}

export const subnetsApi = {
  syncAssets: (organizationId: string, confirmations?: string[]) => http.post<NetworkSyncResult>(`/subnets/sync-assets${qs({ organizationId })}`, { confirmations }),
  getAll: (organizationId: string) => http.getAllPages<Subnet>(`/subnets${qs({ organizationId })}`),
  create: (organizationId: string, data: Omit<Subnet, 'id' | 'ips'>) =>
    http.post<Subnet>(`/subnets${qs({ organizationId })}`, data),
  update: (id: string, data: Omit<Subnet, 'id' | 'ips'>) => http.put<void>(`/subnets/${id}`, data),
  delete: (id: string) => http.delete<void>(`/subnets/${id}`),
  addIp: (subnetId: string, data: Omit<IPEntry, 'id'>) => http.post<IPEntry>(`/subnets/${subnetId}/ips`, data),
  reserveIps: (subnetId: string, targets: IpReservationTarget[], description: string) =>
    http.post<IPEntry[]>(`/subnets/${subnetId}/ips/reserve`, { targets, description }),
  updateIp: (subnetId: string, entry: IPEntry) => http.put<void>(`/subnets/${subnetId}/ips/${entry.id}`, entry),
  deleteIp: (subnetId: string, entryId: string) => http.delete<void>(`/subnets/${subnetId}/ips/${entryId}`),
}

export const licensesApi = {
  getAll: (organizationId: string) => http.getAllPages<License>(`/licenses${qs({ organizationId })}`),
  create: (organizationId: string, data: Omit<License, 'id' | 'status'>) =>
    http.post<License>(`/licenses${qs({ organizationId })}`, { ...data, purchaseDate: requiredApiDate(data.purchaseDate), expiryDate: requiredApiDate(data.expiryDate) }),
  update: (id: string, data: Omit<License, 'id' | 'status'>) => http.put<void>(`/licenses/${id}`, { ...data, purchaseDate: requiredApiDate(data.purchaseDate), expiryDate: requiredApiDate(data.expiryDate) }),
  delete: (id: string) => http.delete<void>(`/licenses/${id}`),
  toggleStar: (id: string) => http.patch<{ starred: boolean }>(`/licenses/${id}/star`),
}

export const contactsApi = {
  getAll: (organizationId: string) => http.getAllPages<Contact>(`/contacts${qs({ organizationId })}`),
  create: (organizationId: string, data: Omit<Contact, 'id'>) =>
    http.post<Contact>(`/contacts${qs({ organizationId })}`, data),
  update: (id: string, data: Omit<Contact, 'id'>) => http.put<void>(`/contacts/${id}`, data),
  delete: (id: string) => http.delete<void>(`/contacts/${id}`),
  toggleStar: (id: string) => http.patch<{ starred: boolean }>(`/contacts/${id}/star`),
}

export const contractsApi = {
  get: (id: string) => http.get<Contract>(`/contracts/${id}`),
  getAll: (organizationId: string) => http.getAllPages<Contract>(`/contracts${qs({ organizationId })}`),
  create: (organizationId: string, data: Omit<Contract, 'id' | 'status'>) =>
    http.post<Contract>(`/contracts${qs({ organizationId })}`, { ...data, startDate: requiredApiDate(data.startDate), endDate: requiredApiDate(data.endDate) }),
  update: (id: string, data: Omit<Contract, 'id' | 'status'>) => http.put<void>(`/contracts/${id}`, { ...data, startDate: requiredApiDate(data.startDate), endDate: requiredApiDate(data.endDate) }),
  delete: (id: string) => http.delete<void>(`/contracts/${id}`),
  toggleStar: (id: string) => http.patch<{ starred: boolean }>(`/contracts/${id}/star`),
  uploadDocument: (id: string, file: File) => http.upload<Contract>(`/contracts/${id}/document`, file),
  downloadDocument: (id: string) => http.getBlob(`/contracts/${id}/document`),
}

export const plansApi = {
  getAll: (organizationId: string) => http.getAllPages<Plan>(`/plans${qs({ organizationId })}`),
  create: (organizationId: string, data: Omit<Plan, 'id' | 'createdAt'>) =>
    http.post<Plan>(`/plans${qs({ organizationId })}`, { ...data, targetDate: requiredApiDate(data.targetDate) }),
  update: (id: string, data: Omit<Plan, 'id' | 'createdAt'>) => http.put<void>(`/plans/${id}`, { ...data, targetDate: requiredApiDate(data.targetDate) }),
  delete: (id: string) => http.delete<void>(`/plans/${id}`),
}

export const incidentsApi = {
  getAll: (organizationId: string) => http.getAllPages<Incident>(`/incidents${qs({ organizationId })}`),
  create: (organizationId: string, data: Omit<Incident, 'id'>) =>
    http.post<Incident>(`/incidents${qs({ organizationId })}`, { ...data, occurredAt: data.occurredAt || new Date().toISOString(), resolvedAt: data.resolvedAt || null }),
  update: (id: string, data: Omit<Incident, 'id'>) => http.put<void>(`/incidents/${id}`, { ...data, occurredAt: data.occurredAt || new Date().toISOString(), resolvedAt: data.resolvedAt || null }),
  delete: (id: string) => http.delete<void>(`/incidents/${id}`),
}

export const knowledgeApi = {
  procedurePdf: (id: string, version: number, language: string) =>
    http.getBlob(`/knowledge/${id}/procedure.pdf${qs({ version: String(version), language })}`),
  history: (id: string, page: number) => http.get<ArticleRecord[]>(`/knowledge/${id}/history?page=${page}`),
  command: (id: string, command: ArticleCommand) => http.post<void>(`/knowledge/${id}/actions`, command),
  getAll: (organizationId: string) => http.getAllPages<KnowledgeArticle>(`/knowledge${qs({ organizationId })}`),
  get: (id: string) => http.get<KnowledgeArticle>(`/knowledge/${id}`),
  create: (organizationId: string, data: Omit<KnowledgeArticle, 'id' | 'updatedAt'>) =>
    http.post<KnowledgeArticle>(`/knowledge${qs({ organizationId })}`, data),
  update: (id: string, data: Omit<KnowledgeArticle, 'id' | 'updatedAt'>) => http.put<void>(`/knowledge/${id}`, data),
  delete: (id: string) => http.delete<void>(`/knowledge/${id}`),
  toggleStar: (id: string) => http.patch<{ starred: boolean }>(`/knowledge/${id}/star`),
}

export const projectsApi = {
  getAll: (organizationId: string) => http.getAllPages<Project>(`/projects${qs({ organizationId })}`),
  create: (organizationId: string, data: Omit<Project, 'id' | 'createdAt' | 'taskCount'>) =>
    http.post<Project>(`/projects${qs({ organizationId })}`, data),
  update: (id: string, data: Omit<Project, 'id' | 'createdAt' | 'taskCount'>) => http.put<void>(`/projects/${id}`, data),
  delete: (id: string) => http.delete<void>(`/projects/${id}`),
}

export const tasksApi = {
  updateStatus: (id: string, status: Task['status']) => http.patch<{ status: Task['status'] }>(`/tasks/${id}/status`, { status }),
  getAll: (organizationId: string) => http.getAllPages<Task>(`/tasks${qs({ organizationId })}`),
  create: (organizationId: string, data: Omit<Task, 'id' | 'createdAt'>) =>
    http.post<Task>(`/tasks${qs({ organizationId })}`, { ...data, dueDate: requiredApiDate(data.dueDate) }),
  update: (id: string, data: Omit<Task, 'id' | 'createdAt'>) => http.put<void>(`/tasks/${id}`, { ...data, dueDate: requiredApiDate(data.dueDate) }),
  delete: (id: string) => http.delete<void>(`/tasks/${id}`),
}

export const groupsApi = {
  getAll: (organizationId: string) => http.getAllPages<Group>(`/groups${qs({ organizationId })}`),
  create: (organizationId: string, data: Omit<Group, 'id' | 'createdAt'>) =>
    http.post<Group>(`/groups${qs({ organizationId })}`, data),
  update: (id: string, data: Omit<Group, 'id' | 'createdAt'>) => http.put<void>(`/groups/${id}`, data),
  delete: (id: string) => http.delete<void>(`/groups/${id}`),
}

export const warrantyApi = {
  getAll: (organizationId: string) => http.getAllPages<WarrantyItem>(`/warranties${qs({ organizationId })}`),
  create: (organizationId: string, data: Omit<WarrantyItem, 'status'>) =>
    http.post<WarrantyItem>(`/warranties${qs({ organizationId })}`, { ...data, purchaseDate: requiredApiDate(data.purchaseDate), warrantyEndDate: requiredApiDate(data.warrantyEndDate) }),
  update: (id: string, data: Omit<WarrantyItem, 'id' | 'status'>) => http.put<void>(`/warranties/${id}`, { ...data, purchaseDate: requiredApiDate(data.purchaseDate), warrantyEndDate: requiredApiDate(data.warrantyEndDate) }),
  delete: (id: string) => http.delete<void>(`/warranties/${id}`),
  toggleStar: (id: string) => http.patch<{ starred: boolean }>(`/warranties/${id}/star`),
  uploadDocument: (id: string, file: File) => http.upload<WarrantyItem>(`/warranties/${id}/document`, file),
  downloadDocument: (id: string) => http.getBlob(`/warranties/${id}/document`),
}

export const filesApi = {
  getFolders: (organizationId: string, parentFolderId?: string) =>
    http.getAllPages<FileFolder>(`/files/folders${qs({ organizationId, parentFolderId })}`),
  createFolder: (organizationId: string, name: string, parentFolderId?: string) =>
    http.post<FileFolder>(`/files/folders${qs({ organizationId })}`, { name, parentFolderId }),
  deleteFolder: (id: string) => http.delete<void>(`/files/folders/${id}`),

  getFiles: (organizationId: string, folderId?: string, networkProjects = false) =>
    http.getAllPages<StoredFile>(`/files${qs({ organizationId, folderId, networkProjects: networkProjects ? 'true' : undefined })}`),
  forAsset: (organizationId: string, assetId: string) =>
    http.getAllPages<StoredFile>(`/files${qs({ organizationId, assetId })}`),
  setAssets: (id: string, assetIds: string[]) => http.patch<void>(`/files/${id}/assets`, { assetIds }),
  upload: (organizationId: string, file: File, folderId?: string, networkProject = false) =>
    http.upload<StoredFile>(`/files/upload${qs({ organizationId, folderId, networkProject: networkProject ? 'true' : undefined })}`, file),
  replace: (id: string, file: File, revision?: string) => http.upload<StoredFile>(`/files/${id}/replace${qs({ revision })}`, file),
  deleteFile: (id: string) => http.delete<void>(`/files/${id}`),
  getContent: (id: string) => http.getVersionedBlob(`/files/${id}/content`),
  downloadFile: (id: string) => http.getBlob(`/files/${id}/download`),
  renameFolder: (id: string, name: string) => http.patch<void>(`/files/folders/${id}`, { name }),
  moveFolder: (id: string, newParentFolderId?: string) => http.patch<void>(`/files/folders/${id}/move`, { newParentFolderId }),
  renameFile: (id: string, name: string) => http.patch<void>(`/files/${id}`, { name }),
  moveFile: (id: string, newFolderId?: string) => http.patch<void>(`/files/${id}/move`, { newFolderId }),
}

export const versionApi = {
  getCurrentVersion: () => 
    http.get<string>(`/version`),
  getLatestVersion: () => 
    http.get<string>(`/version/latest`)
}

export interface GlobalEmailSettings {
  enabled: boolean; host: string; port: number; useTls: boolean; username: string
  hasPassword: boolean; fromAddress: string; fromName: string
}

export type MailTemplate = { subject: string; body: string }
export interface NotificationPolicy {
  administrators?: {id:string; displayName:string; email:string}[]
  clientReminderDays: number
  rules: Record<string, string>; expiryWarningDays: number
  templates: Record<string, MailTemplate>; presets: Record<string, MailTemplate>
}
export interface OrganizationNotificationSettings {
  clientReminderDays: number | null; defaultClientReminderDays: number
  rules: Record<string, string>; defaults: Record<string, string>
  inheritExpiryDays: boolean; defaultDays: number
  emailServiceAvailable: boolean; licenseExpiring: boolean; clientTaskCreated: boolean
  incidentCreated: boolean; contractExpiring: boolean; warrantyExpiring: boolean
  roleOrMembershipChanged: boolean; expiryWarningDays: number
}

export const emailSettingsApi = {
  policy: () => http.get<NotificationPolicy>('/admin/email-settings/policy'),
  savePolicy: ({ rules, expiryWarningDays, clientReminderDays, templates }: NotificationPolicy) =>
    http.put<void>('/admin/email-settings/policy', { rules, expiryWarningDays, clientReminderDays, templates }),
  getGlobal: () => http.get<GlobalEmailSettings>('/admin/email-settings'),
  updateGlobal: (data: GlobalEmailSettings & { password?: string }) => http.put<GlobalEmailSettings>('/admin/email-settings', data),
  test: (recipient: string) => http.post<void>('/admin/email-settings/test', { recipient }),
  getOrganization: (organizationId: string) => http.get<OrganizationNotificationSettings>(`/organizations/${organizationId}/notification-settings`),
  updateOrganization: (organizationId: string, { rules, inheritExpiryDays, expiryWarningDays, clientReminderDays }: Pick<OrganizationNotificationSettings, 'rules' | 'inheritExpiryDays' | 'expiryWarningDays' | 'clientReminderDays'>) =>
    http.put<void>(`/organizations/${organizationId}/notification-settings`, { rules, inheritExpiryDays, expiryWarningDays, clientReminderDays }),
}

export const inventoryApi = {
  list: (organizationId: string) => http.getAllPages<InventoryEntry>(`/inventory${qs({ organizationId })}`),
  create: (organizationId: string, input: InventoryValues) => http.post<string>(`/inventory${qs({ organizationId })}`, input),
  update: (organizationId: string, id: string, input: InventoryValues & { version: number }) =>
    http.put<string>(`/inventory/${id}${qs({ organizationId })}`, input),
  history: (id: string, page: number) => http.get<InventoryRevision[]>(`/inventory/${id}/history?page=${page}`),
  delete: (entry: InventoryEntry) => http.delete<void>(`/inventory/${entry.id}?version=${entry.version}`),
}
