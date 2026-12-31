export type AssetType = typeof import('../lib/assetOptions').ASSET_TYPES[number]
export type AssetStatus = 'online' | 'offline' | 'maintenance' | 'damaged' | 'repair' | 'unknown'
export type PasswordStrength = 'strong' | 'medium' | 'weak'
export type IPEntryStatus = 'used' | 'reserved' | 'free'
export type SubnetType = 'LAN' | 'DMZ' | 'WAN' | 'WLAN' | 'MGMT' | 'VPN'
export type LicenseType = 'Subscription' | 'Perpetual' | 'OEM' | 'Volume' | 'Trial'
export type LicenseCategory = 'Software' | 'OS' | 'Antivirus' | 'Domain' | 'Cloud' | 'Security' | 'Office' | 'Virtualization' | 'Backup' | 'Monitoring' | 'Other'
export type LicenseStatus = 'active' | 'expiring' | 'expired' | 'inactive'
export type ContractCategory = 'Service' | 'Support' | 'Maintenance' | 'Lease' | 'NDA' | 'SLA' | 'Software' | 'Other'
export type ContractStatus = 'active' | 'expiring' | 'expired' | 'draft'
export type Priority = 'high' | 'medium' | 'low'
export type PlanStatus = 'planned' | 'in-progress' | 'completed' | 'cancelled'
export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'low'
export type IncidentStatus = 'open' | 'investigating' | 'resolved' | 'closed'
export type TaskStatus = 'todo' | 'in-progress' | 'done'
export type GroupType = 'AD Security' | 'AD Distribution' | 'AD OU' | 'Local Group' | 'VLAN Group' | 'Project Team' | 'Other'
export type WarrantyType = 'Standard' | 'Extended' | 'On-Site NBD' | 'Carry-In' | 'Mail-In' | 'Other'
export type WarrantyStatus = 'active' | 'expiring' | 'expired'
export type OrgRole = 'ReadOnly' | 'Member' | 'Admin' | 'Owner'
export type SystemRole = 'User' | 'Admin' | 'Client'

export interface AdminUser { id: string; email: string; displayName: string; systemRole: SystemRole; isBlocked: boolean; createdAt: string }

export interface OrganizationInput { name: string; color: string; initials: string; description: string }
export interface CreateOrganizationInput extends OrganizationInput { isTemporary?: boolean; hiddenModules?: string[] }
export interface Organization extends OrganizationInput { id: string; isTemporary: boolean; isArchived: boolean; archivedAt: string | null }
export interface OrganizationSummary { id: string; name: string; role: OrgRole }
export interface OrgMembership extends Organization { role: OrgRole }
export interface OrgMember { userId: string; email: string; displayName: string; role: OrgRole; customRoleId?: string; customRoleName?: string; systemRole?: SystemRole }

export interface ResourcePermission {
  resource: string
  resourceId: string
  canRead: boolean
  canWrite: boolean
}

export interface OrganizationRole {
  id: string
  name: string
  permissions: ResourcePermission[]
}

export interface OrganizationAccess {
  hiddenModules?: string[]
  roleName: string
  canManageRoles: boolean
  permissions: ResourcePermission[]
}

export interface DashboardLayout { maxItems?: number; sectionOrder: string[]; hiddenSections: string[] }

export interface OrderedRecord { id: string; sortIndex?: number | null }

export type RelationKind = 'runsOn' | 'dependsOn' | 'connectsThrough' | 'rackMount'
export interface DisconnectPortsInput { panelId?: string; mountId?: string; rackVersion: number; switchVersion?: number; cableCount: number }
export interface PatchCord { organizerId?: string | null; panelId: string; panelPort: number; switchPort: number; color: number }
export interface AssetRelation { patchCords?: PatchCord[]; id: string; sourceId: string; targetId: string; kind: RelationKind; firstUnit?: number | null; height?: number | null; face?: 'front' | 'rear' | 'both' | null }
export type AssetHierarchyLink = Pick<AssetRelation, "sourceId" | "targetId" | "kind">

export interface AssetFieldChange {
  field: string
  oldValue: string | null
  newValue: string | null
}

export interface AssetHistoryPage {
  activitySince: string
  page: number
  hasMore: boolean
  items: {
    id: string
    occurredAt: string
    actorName: string | null
    action: string
    changedFields: string[]
    changes?: AssetFieldChange[]
    operationNumber: string | null
    operationStatus: string | null
  }[]
}

export interface AssetLocation { id: string; name: string; path: string; parentId: string | null }
export interface NetworkCable { organizerId?: string | null; id?: string; sourceId: string; panelId?: string | null; sourcePort: number; switchId: string; switchPort: number; color: number }
export interface Wiring { mounts: AssetRelation[]; cables: NetworkCable[] }
export interface DevicePort { description: string; connected: boolean }
export interface RackPanel { organizer?: boolean; portsPerSection?: number | null; portsPerRow?: number | null; id: string; name: string; firstUnit: number; height: number; ports: DevicePort[] }
export interface HardwareInput { portsPerSection?: number | null; portsPerRow?: number; version: number; managedSwitch: boolean; ports: DevicePort[]; panels: RackPanel[]; confirmLoss: boolean }
export interface Asset extends OrderedRecord {
  rackSet?: string | null; rackPosition?: number | null
  portsPerSection?: number | null; portsPerRow?: number | null; photoIds?: string[]
  hardwareVersion?: number; managedSwitch?: boolean; ports?: DevicePort[]; panels?: RackPanel[]
  rackUnits?: number | null
  specifications?: InventoryValues['fields']
  locationId?: string | null
  originalLocation?: string | null
  technicalOwner?: string
  criticality?: typeof import('../lib/assetOptions').CRITICALITIES[number]
  id: string; name: string; type: AssetType; status: AssetStatus; location: string
  owner: string; ip: string; updatedAt: string; starred: boolean; tags: string[]; notes: string; serial?: string
}

export interface PasswordEntry extends OrderedRecord {
  folderId?: string | null
  deletedAt?: string | null
  id: string; name: string; username: string; category: string
  tags: string[]; updatedAt: string; strength: PasswordStrength; starred: boolean; notes: string
}

export interface PasswordFolder {
  id: string
  name: string
  parentId: string | null
}

export interface IPEntry extends OrderedRecord { isAutoManaged?: boolean; id: string; ip: string; label: string; status: IPEntryStatus; assetId?: string; plainText?: string; notes: string }

export interface IpReservationTarget { ip: string; entryId?: string }

export interface Subnet extends OrderedRecord {
  id: string; name: string; cidr: string; vlan?: number; type: SubnetType
  gateway: string; dns: string; description: string; ips: IPEntry[]
  dhcpStart?: string | null; dhcpEnd?: string | null
}

export interface License extends OrderedRecord {
  id: string; name: string; vendor: string; category: LicenseCategory; type: LicenseType
  seats: number; seatsUsed: number; purchaseDate: string; expiryDate: string
  cost: number; currency: string; licenseKey: string; notes: string; starred: boolean; status: LicenseStatus
}

export interface Contact extends OrderedRecord {
  id: string; name: string; company: string; role: string; phone: string
  email: string; description: string; tags: string[]; starred: boolean
}

export interface ExternalService {
  scheduled?: boolean; intervalDays?: number | null
  kind: string; billing: string; noticeDate?: string | null; renewalDate?: string | null
  registrar?: string; dns?: string; issuer?: string; domains?: string; installations?: string
  assetId?: string | null; articleId?: string | null; passwordId?: string | null; licenseId?: string | null
}

export interface Contract extends OrderedRecord {
  service?: ExternalService | null
  serviceVersion?: number
  confirmRenewal?: boolean
  paidOn?: string | null
  renewals?: { paidOn?: string | null; at: string; oldEnd: string; newEnd: string; oldCost: number; newCost: number; oldCurrency: string; newCurrency: string }[]
  id: string; name: string; vendor: string; category: ContractCategory
  startDate: string; endDate: string; value: number; currency: string
  autoRenew: boolean; notes: string; starred: boolean; status: ContractStatus
  document?: WarrantyDocument
}

export interface Plan extends OrderedRecord {
  id: string; title: string; description: string; priority: Priority
  status: PlanStatus; targetDate: string; tags: string[];
  assetIds: string[]; subnetIds?: string[]; estimatedCost: number; estimatedHours?: number | null; createdAt: string
}

export interface Incident extends OrderedRecord {
  photoIds?: string[]; photoChanges?: PhotoChange[]; createdByName?: string
  assetIds?: string[]
  id: string; title: string; severity: IncidentSeverity; status: IncidentStatus
  description: string; resolution: string; affectedSystems: string[]
  occurredAt: string; resolvedAt: string | null; tags: string[]
}

export interface ProcedureStep { instruction: string; responsible: string }
export interface ArticleSettings {
  owner: string; reviewDays: number | null; nextReview: string | null
  steps: ProcedureStep[]; reason: string; draft: boolean; changeToken?: string
}
export interface ArticleCommand {
  action: 'submit' | 'publish' | 'draft' | 'retire' | 'verify' | 'restore' | 'start' | 'confirm'
  recordId?: string; step?: number; reason?: string; changeToken?: string
}
export interface ArticleRecord {
  id: string; kind: 'version' | 'baseline' | 'run' | 'verified'; version: number
  actor: string; at: string; reason: string
  snapshot: Pick<KnowledgeArticle, 'title' | 'category' | 'content' | 'tags' | 'state'> & { steps: ProcedureStep[] }
  confirmations: { actor: string; at: string }[]
}
export interface KnowledgeArticle extends OrderedRecord {
  owner?: string; reviewDays?: number | null; nextReview?: string | null; verifiedAt?: string | null
  state?: 'draft' | 'pending' | 'published' | 'retired'
  version?: number; changeToken?: string; requiresReview?: boolean; steps?: ProcedureStep[]
  settings?: ArticleSettings
  assetIds?: string[]
  id: string; title: string; category: string; content: string
  tags: string[]; updatedAt: string; starred: boolean
}

export interface Project extends OrderedRecord { id: string; name: string; description: string; color: string; createdAt: string; taskCount: number }

export interface PhotoChange { id: string; content: string | null }
export interface Task extends OrderedRecord {
  photoIds?: string[]
  photoChanges?: PhotoChange[]
  assetIds?: string[]
  createdByUserId?: string; createdByName?: string
  id: string; title: string; description: string; priority: Priority
  status: TaskStatus; assignee: string; dueDate: string; tags: string[]; createdAt: string
  projectId?: string
}

export interface Group extends OrderedRecord {
  id: string; name: string; type: GroupType; description: string; purpose: string
  members: string[]; linkedAssets: string[]; tags: string[]; createdAt: string
}

export interface WarrantyDocument { name: string; mimeType: string; size: number }

export interface WarrantyItem extends OrderedRecord {
  id: string; name: string; vendor: string; serialNumber: string
  purchaseDate: string; warrantyEndDate: string; warrantyType: WarrantyType
  contactName: string; contactPhone: string; contactEmail: string
  notes: string; assetId?: string; document?: WarrantyDocument
  starred: boolean; status: WarrantyStatus
}

export interface FileFolder extends OrderedRecord { id: string; name: string; parentFolderId?: string; createdAt: string }
export interface StoredFile extends OrderedRecord { assetIds?: string[]; id: string; name: string; mimeType: string; size: number; folderId?: string; uploadedAt: string }

export interface Toast { id: string; message: string; type: 'success' | 'error' | 'info' }

export interface InventoryValues {
  number: string
  name: string
  receivedOn: string | null
  unitValue: number | null
  quantity: number
  fields: { label: string; value: string }[]
  assetIds: string[]
}
export interface InventoryEntry extends InventoryValues { id: string; version: number; sortIndex?: number | null }
export interface InventoryRevision extends InventoryValues { at: string; actor: string }
